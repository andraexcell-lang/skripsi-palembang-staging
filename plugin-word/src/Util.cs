using System;
using System.IO;
using System.Text.RegularExpressions;

namespace SkripsiPalembang.Addin
{
    // Utilitas umum: log, normalisasi teks, pencocok judul (port dari taskpane.js)
    internal static class Util
    {
        public const string Versi = "1.2.1";

        static string LogDir
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SkripsiPalembang"); }
        }

        public static void Log(string pesan)
        {
            try
            {
                Directory.CreateDirectory(LogDir);
                File.AppendAllText(Path.Combine(LogDir, "addin.log"),
                    DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + pesan + Environment.NewLine);
            }
            catch { }
        }

        // Lowercase + spasi tunggal + trim (setara norm() di taskpane.js)
        public static string Norm(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return Regex.Replace(s, @"\s+", " ").Trim().ToLowerInvariant();
        }

        public static string Bersih(string s)
        {
            if (s == null) return "";
            return s.TrimEnd('\r', '\n', '\a', '\f');
        }

        // Port persis cocokJudul() di taskpane.js:
        // label polos cocok dengan judul "1.1 Label" / "(2) Label" / "Label:" / "Label";
        // tolak baris TOC (titik-titik/tab) dan paragraf panjang (>120 huruf).
        public static bool CocokJudul(string teks, string label)
        {
            string raw = teks ?? "";
            string tt = Norm(raw);
            string ll = Norm(label);
            if (ll.Length == 0 || tt.Length == 0 || tt.Length > 120) return false;
            if (Regex.IsMatch(raw, @"\.{2,}")) return false;
            if (raw.IndexOf('\t') >= 0) return false;
            if (tt == ll || tt == ll + ":") return true;
            if (tt.EndsWith(ll, StringComparison.Ordinal))
            {
                string pre = tt.Substring(0, tt.Length - ll.Length).Trim();
                if (pre.Length > 0 && (Regex.IsMatch(pre, @"^[\d.()\s-]+$") || Regex.IsMatch(pre, @"^bab\s+([ivx]+|\d+)\s*$"))) return true;
            }
            return false;
        }
    }
}
