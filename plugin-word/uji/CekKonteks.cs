using System;
using System.IO;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace CekKonteks
{
    class Program
    {
        [STAThread]
        static void Main()
        {
            try
            {
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | SecurityProtocolType.Tls11 | SecurityProtocolType.Tls;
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
                                }
                            }
                        }
                    }
                }

                Console.WriteLine("Hasil generate diterima (" + fullText.Length + " char). Mencari kemunculan 'Ghozali'...");
                var matches = Regex.Matches(fullText, @".{0,60}Ghozali.{0,60}", RegexOptions.IgnoreCase);
                foreach (Match m in matches)
                {
                    Console.WriteLine("--> " + m.Value.Replace("\n", " "));
                }

                Console.WriteLine("\nMencari sitasi tahun (19xx atau 20xx)...");
                var yearMatches = Regex.Matches(fullText, @"\([A-Za-z\s&,]+(19\d\d|20\d\d)\)");
                foreach (Match ym in yearMatches)
                {
                    Console.WriteLine("Sitasi: " + ym.Value);
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine("Error: " + ex.Message);
            }
        }
    }
}
