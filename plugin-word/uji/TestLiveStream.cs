using System;
using System.IO;
using System.Net;
using System.Text;
using System.Collections.Generic;
using Microsoft.Office.Interop.Word;
using SkripsiPalembang.Addin;

namespace TestLiveStream
{
    class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            Console.WriteLine("Memulai Uji Generate Live Stream AI langsung ke Word...");
            System.Net.ServicePointManager.SecurityProtocol = System.Net.SecurityProtocolType.Tls12 | System.Net.SecurityProtocolType.Tls11 | System.Net.SecurityProtocolType.Tls;
            Application app = null;
            try
            {
                app = (Application)System.Runtime.InteropServices.Marshal.GetActiveObject("Word.Application");
                Koneksi.App = app;
                Document doc = app.ActiveDocument;
                Console.WriteLine("Word aktif: " + doc.Name);

                // Ambil apiKey dan apiUrl dari Windows Registry
                string apiKey = "", apiUrl = "";
                Microsoft.Win32.RegistryKey rk = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\SkripsiPalembang");
                if (rk != null)
                {
                    apiKey = Convert.ToString(rk.GetValue("ApiKey", ""));
                    apiUrl = Convert.ToString(rk.GetValue("ApiUrl", ""));
                    rk.Close();
                }

                if (string.IsNullOrEmpty(apiUrl)) apiUrl = "https://skripsi-palembang-saas-production.up.railway.app";
                Console.WriteLine("API URL: " + apiUrl);
                Console.WriteLine("API Key: " + (string.IsNullOrEmpty(apiKey) ? "(kosong)" : apiKey.Substring(0, 8) + "..."));

                // 1. Ambil daftar project
                var reqProj = (HttpWebRequest)WebRequest.Create(apiUrl + "/api/projects");
                reqProj.Method = "GET";
                reqProj.Headers.Add("X-API-Key", apiKey);
                string projJson = "";
                using (var res = reqProj.GetResponse())
                using (var reader = new StreamReader(res.GetResponseStream()))
                {
                    projJson = reader.ReadToEnd();
                }

                // Cari ID proyek pertama
                int idIdx = projJson.IndexOf("\"id\":\"");
                if (idIdx < 0) throw new Exception("Tidak menemukan proyek di akun ini.");
                string pid = projJson.Substring(idIdx + 6, 36);
                Console.WriteLine("Target Proyek ID: " + pid);

                // 2. Request streaming generate sub-bab "1.2 Identifikasi Masalah"
                string targetBab = "bab1";
                string targetSub = "Identifikasi Masalah";
                Console.WriteLine("\nMemanggil AI generator: " + targetBab + " / " + targetSub + "...");

                var reqStream = (HttpWebRequest)WebRequest.Create(apiUrl + "/api/projects/" + pid + "/generate-subbab-stream");
                reqStream.Method = "POST";
                reqStream.ContentType = "application/json";
                reqStream.Headers.Add("X-API-Key", apiKey);

                string body = "{\"bab\":\"" + targetBab + "\",\"sub\":\"" + targetSub + "\"}";
                byte[] bodyBytes = Encoding.UTF8.GetBytes(body);
                using (var reqStreamWriter = reqStream.GetRequestStream())
                {
                    reqStreamWriter.Write(bodyBytes, 0, bodyBytes.Length);
                }

                string fullText = "";
                using (var resStream = reqStream.GetResponse())
                using (var reader = new StreamReader(resStream.GetResponseStream()))
                {
                    string line;
                    while ((line = reader.ReadLine()) != null)
                    {
                        if (line.StartsWith("data: "))
                        {
                            string jsonChunk = line.Substring(6);
                            if (jsonChunk.Contains("\"t\":"))
                            {
                                int tIdx = jsonChunk.IndexOf("\"t\":\"");
                                if (tIdx >= 0)
                                {
                                    string tVal = jsonChunk.Substring(tIdx + 5);
                                    int endQuote = tVal.LastIndexOf("\"");
                                    if (endQuote >= 0) tVal = tVal.Substring(0, endQuote);
                                    // Unescape
                                    tVal = tVal.Replace("\\n", "\n").Replace("\\\"", "\"").Replace("\\\\", "\\");
                                    fullText += tVal;
                                    Console.Write(".");
                                }
                            }
                        }
                    }
                }

                Console.WriteLine("\n\nSelesai generate! Total teks: " + fullText.Length + " karakter.");
                Console.WriteLine("\n--- HASIL DARI AI GENERATOR ---");
                Console.WriteLine(fullText);

                // 3. Sisipkan hasil ke Word via engine Jembatan.SisipSub
                Console.WriteLine("\nMenyisipkan teks hasil ke Microsoft Word via Jembatan.SisipSub...");
                var blok = new List<Dictionary<string, object>>();
                var item = new Dictionary<string, object>();
                item["teks"] = fullText;
                item["size"] = 12;
                blok.Add(item);

                Jembatan.Proses("sisipSub", new Dictionary<string, object>
                {
                    { "label", "1.2 Identifikasi Masalah" },
                    { "judul", "1.2 Identifikasi Masalah" },
                    { "blok", blok }
                });

                Console.WriteLine("BERHASIL! Sub-bab dan teks telah disisipkan ke Word.");
            }
            catch (Exception ex)
            {
                Console.WriteLine("ERR: " + ex.ToString());
            }
        }
    }
}
