using System;
using System.IO;
using System.Net;
using System.Text;
using System.Collections.Generic;

namespace TestLiveStreamForce
{
    class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            Console.WriteLine("Memulai Uji Generate Ulang Bab 1 (Force Fresh dari AI)...");
            System.Net.ServicePointManager.SecurityProtocol = System.Net.SecurityProtocolType.Tls12 | System.Net.SecurityProtocolType.Tls11 | System.Net.SecurityProtocolType.Tls;
            try
            {
                string apiKey = "", apiUrl = "";
                Microsoft.Win32.RegistryKey rk = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\SkripsiPalembang");
                if (rk != null)
                {
                    apiKey = Convert.ToString(rk.GetValue("ApiKey", ""));
                    apiUrl = Convert.ToString(rk.GetValue("ApiUrl", ""));
                    rk.Close();
                }

                if (string.IsNullOrEmpty(apiUrl)) apiUrl = "https://skripsi-palembang-saas-production.up.railway.app";
                string pid = "2338f61a-e862-46b9-b8ea-e72a76e24210";

                var reqStream = (HttpWebRequest)WebRequest.Create(apiUrl + "/api/projects/" + pid + "/generate-subbab-stream");
                reqStream.Method = "POST";
                reqStream.ContentType = "application/json";
                reqStream.Headers.Add("X-API-Key", apiKey);

                // Kirim force: true agar mengabaikan cache lama di database!
                string body = "{\"bab\":\"bab1\",\"sub\":\"Latar Belakang\",\"force\":true}";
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
                                    tVal = tVal.Replace("\\n", "\n").Replace("\\\"", "\"").Replace("\\\\", "\\");
                                    fullText += tVal;
                                    Console.Write(".");
                                }
                            }
                        }
                    }
                }

                Console.WriteLine("\n\nSelesai generate fresh AI! Panjang teks: " + fullText.Length);
                Console.WriteLine("\n--- 500 KARAKTER AWAL TEKS FRESH ---");
                Console.WriteLine(fullText.Substring(0, Math.Min(500, fullText.Length)));
                
                // Cek apakah masih ada nama terlarang
                string[] terlarang = new string[] { "Sekaran", "Sugiyono", "Ghozali", "Creswell", "Herzberg, 1959", "Bandura, 1997", "Bandura, 1977", "2016", "2018", "2019", "2020", "2021" };
                Console.WriteLine("\n--- AUDIT KATA TERLARANG ---");
                foreach (var t in terlarang)
                {
                    if (fullText.Contains(t))
                    {
                        Console.WriteLine("DITEMUKAN: " + t);
                    }
                    else
                    {
                        Console.WriteLine("BERSIH: " + t);
                    }
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine("ERR: " + ex.ToString());
            }
        }
    }
}
