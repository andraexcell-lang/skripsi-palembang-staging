using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Microsoft.Office.Interop.Word;
using Microsoft.Web.WebView2.Core;

namespace SkripsiPalembang.Addin
{
    // Jembatan JSON antara panel.html (WebView2) dan objek Word.
    // Protokol: web -> {id, cmd, data}   native -> {id, ok, data|error}
    //
    // Sisip memakai engine Selection (TypeText/TypeParagraph + format per paragraf).
    // Catatan: Range.InsertXML DITOLAK Word untuk XML buatan kita (diuji menyeluruh
    // di uji/UjiKata.cs) — satu-satunya XML yang diterima adalah WordOpenXML milik Word).
    internal static class Jembatan
    {
        static readonly JavaScriptSerializer Js = new JavaScriptSerializer();

        const int WdFieldEmpty = -1;
        const int WdHeaderFooterPrimary = 1;

        public static void Diterima(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            string balasId = null;
            try
            {
                Dictionary<string, object> msg = Js.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson);
                if (msg.ContainsKey("id")) balasId = Convert.ToString(msg["id"]);
                string cmd = msg.ContainsKey("cmd") ? Convert.ToString(msg["cmd"]) : "";
                Dictionary<string, object> data = msg.ContainsKey("data") ? msg["data"] as Dictionary<string, object> : null;
                if (data == null) data = new Dictionary<string, object>();

                Dictionary<string, object> resp = new Dictionary<string, object>();
                resp["id"] = balasId;
                try
                {
                    resp["ok"] = true;
                    resp["data"] = Proses(cmd, data);
                }
                catch (Exception ex)
                {
                    resp["ok"] = false;
                    resp["error"] = ex.Message;
                    Util.Log("ERR " + cmd + ": " + ex.Message);
                }
                CoreWebView2 wv = sender as CoreWebView2;
                if (wv != null) wv.PostWebMessageAsJson(Js.Serialize(resp));
            }
            catch (Exception ex) { Util.Log("Jembatan: " + ex); }
        }

        // ---------------- pemetaan JSON ----------------

        static string GS(Dictionary<string, object> d, string k, string def)
        {
            if (!d.ContainsKey(k) || d[k] == null) return def;
            return Convert.ToString(d[k]);
        }

        static bool GB(Dictionary<string, object> d, string k, bool def)
        {
            if (!d.ContainsKey(k) || d[k] == null) return def;
            try { return Convert.ToBoolean(d[k]); } catch { return def; }
        }

        static int GI(Dictionary<string, object> d, string k, int def)
        {
            if (!d.ContainsKey(k) || d[k] == null) return def;
            try { return Convert.ToInt32(d[k]); } catch { return def; }
        }

        static List<Dictionary<string, object>> GA(Dictionary<string, object> d, string k)
        {
            List<Dictionary<string, object>> outp = new List<Dictionary<string, object>>();
            if (!d.ContainsKey(k) || d[k] == null) return outp;
            // JavaScriptSerializer mengembalikan ArrayList untuk array JSON —
            // "as object[]" menghasilkan null (terbukti: blok cover terbaca 0).
            System.Collections.IEnumerable arr = d[k] as System.Collections.IEnumerable;
            if (arr == null) return outp;
            foreach (object o in arr)
            {
                if (o is string) continue;
                Dictionary<string, object> it = o as Dictionary<string, object>;
                if (it != null) outp.Add(it);
            }
            return outp;
        }

        internal static object Proses(string cmd, Dictionary<string, object> data)
        {
            switch (cmd)
            {
                case "ping":
                    return new { versi = Util.Versi, word = App() == null ? "?" : Convert.ToString(App().Version) };
                case "errJs":
                    // Laporan error JavaScript dari panel (window.onerror) — kunci debug UI
                    Util.Log("ERRJS: " + GS(data, "pesan", "(tanpa pesan)"));
                    return new { };
                case "baca":
                    return Baca();
                case "sisip":
                    Util.Log("sisip diterima: posisi=" + GS(data, "posisi", "kursor")
                        + ", blok=" + GA(data, "blok").Count);
                    return Sisip(GS(data, "posisi", "kursor"), GA(data, "blok"));
                case "sisipSub":
                    return SisipSub(GS(data, "label", ""), GS(data, "judul", ""), GA(data, "blok"));
                case "gantiDapus":
                    return GantiDapus(Doc(), GA(data, "baris"));
                case "nomorHalaman":
                    return NomorHalaman(GS(data, "gaya", "arab"));
                case "bacaSeleksi":
                    return new { teks = App().Selection.Range.Text };
                case "gantiSeleksi":
                    App().Selection.Range.Text = GS(data, "teks", "");
                    return new { ok = true };
                case "aturHalaman":
                    AturHalamanA4(Doc());
                    return new { ok = true };
                case "simpanKunci":
                    try
                    {
                        Microsoft.Win32.RegistryKey rk = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(@"Software\SkripsiPalembang");
                        if (rk != null)
                        {
                            rk.SetValue("ApiKey", GS(data, "key", ""));
                            rk.SetValue("ApiUrl", GS(data, "api", ""));
                            rk.Close();
                        }
                    }
                    catch (Exception ex) { Util.Log("simpanKunci err: " + ex.Message); }
                    return new { ok = true };
                case "bacaKunci":
                    string k = "", u = "";
                    try
                    {
                        Microsoft.Win32.RegistryKey rk = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\SkripsiPalembang");
                        if (rk != null)
                        {
                            k = Convert.ToString(rk.GetValue("ApiKey", ""));
                            u = Convert.ToString(rk.GetValue("ApiUrl", ""));
                            rk.Close();
                        }
                    }
                    catch (Exception ex) { Util.Log("bacaKunci err: " + ex.Message); }
                    return new { key = k, api = u };
                default:
                    throw new Exception("Perintah tidak dikenal: " + cmd);
            }
        }

        // ---------------- Word dasar ----------------

        static Application App() { return Koneksi.App; }

        static Document Doc()
        {
            Application app = App();
            if (app == null) throw new Exception("Add-in belum terhubung ke Word.");
            if (app.Documents.Count == 0) throw new Exception("Buka atau buat dokumen Word dulu.");
            return app.ActiveDocument;
        }

        static string TeksParagraf(Document doc, int idx1)
        {
            return Util.Bersih(doc.Paragraphs[idx1].Range.Text);
        }

        // Seluruh paragraf dokumen (untuk pindai sub-bab kosong)
        static object Baca()
        {
            Document doc = Doc();
            int n = Math.Min(doc.Paragraphs.Count, 4000);
            List<string> arr = new List<string>(n);
            for (int i = 1; i <= n; i++) arr.Add(TeksParagraf(doc, i));
            return new { paragraf = arr };
        }

        // Cari paragraf judul (kemunculan terakhir, seperti taskpane.js) — 1-based, -1 bila tak ada
        internal static int CariJudul(Document doc, string label)
        {
            int n = doc.Paragraphs.Count;
            for (int i = n; i >= 1; i--)
            {
                if (Util.CocokJudul(TeksParagraf(doc, i), label)) return i;
            }
            return -1;
        }

        // ---------------- engine sisip ----------------

        // Atur Halaman & Margin standar skripsi/tesis (A4, 4-4-3-3 cm).
        // 1 cm = 72 / 2.54 = 28.3464567 pt.
        // Top = 4 cm (113.39 pt), Left = 4 cm (113.39 pt), Bottom = 3 cm (85.04 pt), Right = 3 cm (85.04 pt).
        internal static void AturHalamanA4(Document doc)
        {
            try
            {
                PageSetup ps = doc.PageSetup;
                ps.PaperSize = WdPaperSize.wdPaperA4;
                ps.TopMargin = 113.39f;      // 4 cm
                ps.LeftMargin = 113.39f;     // 4 cm
                ps.BottomMargin = 85.04f;    // 3 cm
                ps.RightMargin = 85.04f;     // 3 cm
                Util.Log("PageSetup diatur ke A4 (4-4-3-3 cm)");
            }
            catch (Exception e)
            {
                Util.Log("AturHalamanA4 gagal: " + e.Message);
            }
        }

        static bool AdalahJudulSubBab(string s)
        {
            if (string.IsNullOrEmpty(s)) return false;
            string t = s.Trim();
            if (t.Length == 0 || t.Length > 120) return false;
            // 1.1 / 1.1. / 1.1.1 atau "A. Judul Sub" (bila huruf kapital tunggal di awal kata)
            // Pola sub-bab multi-angka "1.1 Judul"
            if (Regex.IsMatch(t, @"^\d+\.\d+(?:\.\d+)*\.?\s+\S")) return true;
            // Pola huruf "A. Judul" (huruf kapital diikuti titik dan spasi)
            if (Regex.IsMatch(t, @"^[A-Z]\.\s+[A-Z]")) return true;
            return false;
        }

        static bool AdalahDaftarBernomor(string s, out float gantungOffset)
        {
            gantungOffset = 0;
            if (string.IsNullOrEmpty(s)) return false;
            string t = s.TrimStart();
            // Pola penomoran butir daftar:
            // "1. ", "2. ", "10. " -> offset ~18 pt
            // "a. ", "b. ", "a) ", "1) " -> offset ~18 pt
            // Kecualikan "1.1 ", "1.2.3 " karena itu sub-bab
            if (Regex.IsMatch(t, @"^(?:\d+\.|\([0-9a-zA-Z]+\)|[a-zA-Z]\.|\d+\))\s+") && !Regex.IsMatch(t, @"^\d+\.\d+"))
            {
                gantungOffset = 18f; // hanging indent 18 pt (~0.63 cm)
                return true;
            }
            return false;
        }

        static bool AdalahCaptionTabel(string s)
        {
            if (string.IsNullOrEmpty(s)) return false;
            string t = s.Trim().Trim('*', '_', '`', '#').Trim();
            return Regex.IsMatch(Util.Norm(t), @"^tabel\s+\d");
        }

        static bool AdalahSumberTabel(string s)
        {
            if (string.IsNullOrEmpty(s)) return false;
            string t = s.Trim().Trim('*', '_', '`', '#').Trim();
            return Regex.IsMatch(t, @"^(?:sumber|source)\s*[:：]", RegexOptions.IgnoreCase);
        }

        static int CariBabTerakhirSebelum(Document doc, int pos)
        {
            try
            {
                int n = doc.Paragraphs.Count;
                int idx = 1;
                // cari paragraf yang memuat pos
                for (int i = 1; i <= n; i++)
                {
                    if (doc.Paragraphs[i].Range.Start <= pos) idx = i;
                    else break;
                }
                for (int i = idx; i >= 1; i--)
                {
                    string txt = Util.Norm(TeksParagraf(doc, i));
                    Match m = Regex.Match(txt, @"^bab\s+([ivx]+|\d+)");
                    if (m.Success)
                    {
                        string val = m.Groups[1].Value;
                        int num;
                        if (int.TryParse(val, out num)) return num;
                        int r = RomawiKeAngka(val);
                        if (r > 0) return r;
                    }
                }
            }
            catch { }
            return 1;
        }

        static int RomawiKeAngka(string r)
        {
            if (string.IsNullOrEmpty(r)) return 0;
            string s = r.Trim().ToLowerInvariant();
            if (s == "i") return 1;
            if (s == "ii") return 2;
            if (s == "iii") return 3;
            if (s == "iv") return 4;
            if (s == "v") return 5;
            if (s == "vi") return 6;
            if (s == "vii") return 7;
            if (s == "viii") return 8;
            if (s == "ix") return 9;
            if (s == "x") return 10;
            return 0;
        }

        static int HitungTabelBabSebelum(Document doc, int pos, int bab)
        {
            int count = 0;
            try
            {
                int n = doc.Paragraphs.Count;
                for (int i = 1; i <= n; i++)
                {
                    Paragraph p = doc.Paragraphs[i];
                    if (p.Range.Start >= pos) break;
                    string t = Util.Norm(p.Range.Text);
                    if (Regex.IsMatch(t, @"^tabel\s+" + bab + @"\.\d+"))
                    {
                        count++;
                    }
                }
            }
            catch { }
            return count;
        }

        static void FormatParagraf(Range pp, int size, bool bold, bool center, bool hang)
        {
            pp.Font.Name = "Times New Roman";
            pp.Font.Size = size;
            pp.Font.Bold = bold ? -1 : 0;
            pp.Font.Color = WarnaOtomatis;
            pp.ParagraphFormat.Alignment = center
                ? WdParagraphAlignment.wdAlignParagraphCenter
                : WdParagraphAlignment.wdAlignParagraphJustify;
            pp.ParagraphFormat.SpaceBefore = 0;
            pp.ParagraphFormat.SpaceAfter = 0;
            pp.ParagraphFormat.LineSpacingRule = WdLineSpacing.wdLineSpaceDouble; // Tepat 2 spasi
            if (hang)
            {
                pp.ParagraphFormat.LeftIndent = 36;   // 720 twips = 36 pt
                pp.ParagraphFormat.FirstLineIndent = -36;
            }
            else if (!center)
            {
                // Setiap awal paragraf isi menjorok ke dalam 1,27 cm (0.5 inci = 36 pt)
                pp.ParagraphFormat.FirstLineIndent = 36;
            }
            else
            {
                pp.ParagraphFormat.FirstLineIndent = 0;
            }
        }

        // ---------------- tabel dari baris berpipa (format Tridinanti) ----------------
        // Ground truth: TEMPLATE TESIS.docx Universitas Tridinanti — 9 tabel berjudul
        // "Tabel X.Y" (data, kerangka, jadwal, kisi-kisi, statistik, deskripsi) semuanya:
        // border solid 0.5pt hitam (tblBorders single sz=4) di 6 sisi, TNR 12pt,
        // header tebal + rata tengah + latar #BDD6EE (w:fill eksplisit), padding
        // kiri/kanan 5.4pt, spasi sel 0/single, lebar penuh 100%. Sel teks panjang
        // (>20 kar) rata kiri seperti tabel instrumen template.
        const WdColor WarnaOtomatis = (WdColor)(-16777216);
        const WdColor WarnaHeaderTabel = (WdColor)15652541; // #BDD6EE

        static bool BarisPipa(string s)
        {
            string t = (s ?? "").Trim();
            return t.Length > 2 && t[0] == '|' && t.LastIndexOf('|') > 0;
        }

        static List<string> SelDariBaris(string baris)
        {
            string t = baris.Trim();
            if (t.StartsWith("|")) t = t.Substring(1);
            if (t.EndsWith("|")) t = t.Substring(0, t.Length - 1);
            List<string> sel = new List<string>();
            foreach (string c in t.Split('|')) sel.Add(c.Trim());
            return sel;
        }

        static bool BarisPemisah(List<string> sel)
        {
            if (sel.Count == 0) return false;
            foreach (string c in sel)
                if (!Regex.IsMatch(c, @"^:?-{2,}:?$")) return false;
            return true;
        }

        // Gaya "Keterangan" = caption paritas TEMPLATE Tridinanti (pStyle Keterangan,
        // nama internal "caption"): tebal, rata tengah, TNR 12. DAFTAR TABEL memakai
        // field TOC \t "Keterangan,1" sehingga paragraf ber-gaya ini otomatis terbaca —
        // tanpa perlu field SEQ per-bab seperti template asli.
        static void PastikanGayaKeterangan(Document doc)
        {
            try { object cek = doc.Styles["Keterangan"]; return; } catch { }
            try
            {
                Style st = doc.Styles.Add("Keterangan", WdStyleType.wdStyleTypeParagraph);
                st.Font.Name = "Times New Roman";
                st.Font.Size = 12;
                st.Font.Bold = -1;
                st.Font.Color = 0;
                st.ParagraphFormat.Alignment = WdParagraphAlignment.wdAlignParagraphCenter;
                st.ParagraphFormat.SpaceBefore = 0;
                st.ParagraphFormat.SpaceAfter = 0;
                st.ParagraphFormat.LineSpacingRule = WdLineSpacing.wdLineSpaceSingle;
                Util.Log("gaya Keterangan dibuat");
            }
            catch (Exception e) { Util.Log("gaya Keterangan gagal: " + e.Message); }
        }

        // Paragraf tepat SEBELUM posisi tabel (range pos-1 = akhir paragraf sebelumnya).
        // Bila isinya judul tabel ("Tabel 3.1 ..."), pindahkan ke gaya Keterangan agar
        // masuk DAFTAR TABEL — paritas caption bawaan template.
        static void StylerCaptionTabel(Document doc, int posTabel)
        {
            if (posTabel <= 0) return;
            try
            {
                Paragraph judul = doc.Range(posTabel - 1, posTabel - 1).Paragraphs[1];
                if (!Regex.IsMatch(Util.Norm(judul.Range.Text), @"^tabel\s+\d")) return;
                PastikanGayaKeterangan(doc);
                object oGaya = "Keterangan";
                judul.set_Style(ref oGaya);
                judul.Range.ParagraphFormat.Alignment = WdParagraphAlignment.wdAlignParagraphCenter;
                judul.Range.ParagraphFormat.SpaceBefore = 0;
                judul.Range.ParagraphFormat.SpaceAfter = 0;
                judul.Range.Font.Bold = -1;
                judul.Range.Font.Color = 0;
                // "Keterangan" bisa jadi gaya BAWAAN Word (Calibri 9pt) — paksa TNR 12
                // tetap pada paragraf caption agar paritas template Tridinanti.
                judul.Range.Font.Name = "Times New Roman";
                judul.Range.Font.Size = 12;
                Util.Log("caption tabel → gaya Keterangan: " + Util.Norm(judul.Range.Text));
            }
            catch (Exception e) { Util.Log("caption tabel gagal: " + e.Message); }
        }

        // Bangun tabel Word dari run baris berpipa di posisi seleksi. true bila tabel
        // terbentuk (seleksi sudah berpindah ke akhir tabel); false = biarkan panel
        // memperlakukannya sebagai teks biasa (baris berpipa tunggal / isi kosong).
        static bool SisipTabelDariPipa(Document doc, Selection sel, List<string> barisPipa)
        {
            List<List<string>> rows = new List<List<string>>();
            int kolom = 0;
            foreach (string b in barisPipa)
            {
                List<string> isi = SelDariBaris(b);
                if (BarisPemisah(isi)) continue;
                if (isi.Count > kolom) kolom = isi.Count;
                rows.Add(isi);
            }
            if (rows.Count < 2 || kolom < 2) return false;

            // Sebelum tabel disisipkan: pastikan ada judul tabel ("Tabel X.Y Judul Tabel").
            // Bila paragraf sebelum tabel belum memiliki judul tabel, generate otomatis
            // nomor tabel sesuai Bab (misal: "Tabel 1.1") dengan format tebal rata tengah (TNR 12).
            int posJudul = sel.Start;
            try
            {
                bool sudahAdaJudul = false;
                if (posJudul > 0)
                {
                    Paragraph pSebelum = doc.Range(posJudul - 1, posJudul - 1).Paragraphs[1];
                    string tSeb = Util.Bersih(pSebelum.Range.Text);
                    if (AdalahCaptionTabel(tSeb)) sudahAdaJudul = true;
                }
                if (!sudahAdaJudul)
                {
                    int bab = CariBabTerakhirSebelum(doc, posJudul);
                    int noTabel = HitungTabelBabSebelum(doc, posJudul, bab) + 1;
                    string headerDesc = "";
                    if (rows.Count > 0 && rows[0].Count > 0)
                    {
                        headerDesc = string.Join(" / ", rows[0].ToArray());
                    }
                    string capBaru = "Tabel " + bab + "." + noTabel + (headerDesc.Length > 0 ? " " + headerDesc : "");
                    sel.TypeText(capBaru);
                    sel.TypeParagraph();
                    Paragraph pBaru = doc.Range(sel.Start - 1, sel.Start - 1).Paragraphs[1];
                    PastikanGayaKeterangan(doc);
                    object oG = "Keterangan";
                    pBaru.set_Style(ref oG);
                    pBaru.Range.Font.Name = "Times New Roman";
                    pBaru.Range.Font.Size = 12;
                    pBaru.Range.Font.Bold = -1;
                    pBaru.Range.Font.Color = 0;
                    pBaru.Range.ParagraphFormat.Alignment = WdParagraphAlignment.wdAlignParagraphCenter;
                    pBaru.Range.ParagraphFormat.SpaceBefore = 6;
                    pBaru.Range.ParagraphFormat.SpaceAfter = 0;
                    pBaru.Range.ParagraphFormat.LineSpacingRule = WdLineSpacing.wdLineSpaceSingle;
                    pBaru.Range.ParagraphFormat.FirstLineIndent = 0;
                    posJudul = sel.Start;
                }
            }
            catch (Exception ex) { Util.Log("SisipCaptionTabelOtomatis: " + ex.Message); }

            Range tr = doc.Range(sel.Start, sel.Start);
            Table tbl = doc.Tables.Add(tr, rows.Count, kolom);
            for (int i = 0; i < rows.Count; i++)
            {
                for (int j = 0; j < rows[i].Count; j++)
                {
                    if (rows[i][j].Length == 0) continue;
                    try { tbl.Cell(i + 1, j + 1).Range.Text = rows[i][j]; } catch { }
                }
            }

            tbl.Range.Font.Name = "Times New Roman";
            tbl.Range.Font.Size = 11;
            tbl.Range.Font.Bold = 0;
            tbl.Range.Font.Italic = 0;
            tbl.Range.Font.Color = WarnaOtomatis;
            for (int b = -1; b >= -6; b--)
            {
                try
                {
                    Border brd = tbl.Borders[(WdBorderType)b];
                    brd.LineStyle = WdLineStyle.wdLineStyleSingle;
                    brd.LineWidth = WdLineWidth.wdLineWidth050pt;
                    brd.Color = WarnaOtomatis;
                }
                catch { }
            }
            try
            {
                tbl.LeftPadding = 5.4f;
                tbl.RightPadding = 5.4f;
                tbl.TopPadding = 0;
                tbl.BottomPadding = 0;
                tbl.Rows.LeftIndent = 0;
            }
            catch { }
            try { tbl.Rows.HeightRule = WdRowHeightRule.wdRowHeightAtLeast; } catch { }

            Row hr = tbl.Rows[1];
            hr.Range.Font.Bold = -1;
            hr.Range.Shading.BackgroundPatternColor = WarnaHeaderTabel;
            foreach (Cell c in hr.Cells)
            {
                c.Range.ParagraphFormat.Alignment = WdParagraphAlignment.wdAlignParagraphCenter;
                c.Range.ParagraphFormat.SpaceBefore = 0;
                c.Range.ParagraphFormat.SpaceAfter = 0;
                c.Range.ParagraphFormat.LineSpacingRule = WdLineSpacing.wdLineSpaceSingle;
            }
            for (int i = 2; i <= rows.Count; i++)
            {
                for (int j = 1; j <= kolom; j++)
                {
                    Cell c;
                    try { c = tbl.Cell(i, j); } catch { continue; }
                    string isi = Util.Bersih(c.Range.Text);
                    c.Range.ParagraphFormat.Alignment = isi.Length <= 20
                        ? WdParagraphAlignment.wdAlignParagraphCenter
                        : WdParagraphAlignment.wdAlignParagraphLeft;
                    c.Range.ParagraphFormat.SpaceBefore = 0;
                    c.Range.ParagraphFormat.SpaceAfter = 0;
                    c.Range.ParagraphFormat.LineSpacingRule = WdLineSpacing.wdLineSpaceSingle;
                }
            }
            try
            {
                tbl.PreferredWidthType = WdPreferredWidthType.wdPreferredWidthPercent;
                tbl.PreferredWidth = 100;
                tbl.AutoFitBehavior(WdAutoFitBehavior.wdAutoFitWindow);
                tbl.Rows.HeadingFormat = 0;
            }
            catch { }

            sel.SetRange(tbl.Range.End, tbl.Range.End);
            StylerCaptionTabel(doc, posJudul);

            // Periksa apakah baris berikutnya dalam teks adalah keterangan sumber ("Sumber: ...").
            // Bila AI tidak menghasilkan baris sumber (atau lupa), kita sediakan baris sumber default
            // agar dokumen skripsi selalu memiliki keterangan sumber tepat di bawah tabel.
            try
            {
                // Cek apakah paragraf berikutnya sudah merupakan sumber
                bool adaSumberBerikutnya = false;
                if (sel.Start < doc.Content.End)
                {
                    Paragraph pNext = doc.Range(sel.Start, sel.Start).Paragraphs[1];
                    string tNext = Util.Bersih(pNext.Range.Text);
                    if (AdalahSumberTabel(tNext)) adaSumberBerikutnya = true;
                }
                if (!adaSumberBerikutnya)
                {
                    // Sisipkan baris Sumber otomatis jika tidak ada sumber eksplisit
                    string tahunSekarang = DateTime.Now.Year.ToString();
                    sel.TypeText("Sumber: Data Olahan Peneliti, " + tahunSekarang);
                    sel.TypeParagraph();
                    Paragraph pSumber = doc.Range(sel.Start - 1, sel.Start - 1).Paragraphs[1];
                    pSumber.Range.Font.Name = "Times New Roman";
                    pSumber.Range.Font.Size = 10;
                    pSumber.Range.ParagraphFormat.Alignment = WdParagraphAlignment.wdAlignParagraphLeft;
                    pSumber.Range.ParagraphFormat.FirstLineIndent = 0;
                    pSumber.Range.ParagraphFormat.LineSpacingRule = WdLineSpacing.wdLineSpaceSingle;
                    pSumber.Range.ParagraphFormat.SpaceBefore = 0;
                    pSumber.Range.ParagraphFormat.SpaceAfter = 6;
                }
            }
            catch { }

            Util.Log("tabel dibuat: " + rows.Count + " baris x " + kolom + " kolom");
            return true;
        }

        // Gaya Heading bawaan lewat ENUM, bukan nama teks: nama gaya tergantung
        // bahasa UI Word ("Judul 1" di Indonesia, "Heading 1" di Inggris), sedangkan
        // enum WdBuiltinStyle berlaku sama di semua bahasa. Paragraf ber-gaya Heading
        // otomatis jadi entri field DAFTAR ISI (TOC \o "1-3" \u).
        static void TerapkanHeading(Paragraph p, int level)
        {
            WdBuiltinStyle gaya = WdBuiltinStyle.wdStyleHeading1;
            if (level == 2) gaya = WdBuiltinStyle.wdStyleHeading2;
            else if (level >= 3) gaya = WdBuiltinStyle.wdStyleHeading3;
            // PIA di-embed → set_Style(ref object), bukan properti Style.
            object o = gaya;
            try { p.set_Style(ref o); } catch { }
            // Heading bawaan bisa berwarna biru (tema Office) — paksa hitam.
            try { p.Range.Font.Color = WarnaOtomatis; } catch { }
            try { p.Range.Font.Name = "Times New Roman"; } catch { }
            try
            {
                p.Range.ParagraphFormat.SpaceBefore = 12; // 12 pt
                p.Range.ParagraphFormat.SpaceAfter = 6;   // 6 pt
                p.Range.ParagraphFormat.LineSpacingRule = WdLineSpacing.wdLineSpaceSingle;
                p.Range.ParagraphFormat.FirstLineIndent = 0;
            }
            catch { }
        }

        // Sisipkan daftar item di posisi pos (0 = awal dokumen):
        //   {teks, bold, size, center, hang, pageBreak, heading:1|2|3, toc:"isi"|"tabel"}
        // tiap baris \n menjadi paragraf baru; pageBreak = paragraf BERIKUTNYA mulai halaman baru;
        // heading = paragraf memakai gaya Heading (Judul) level itu → tampil di DAFTAR ISI;
        // mulaiHalaman = paragraf INI sendiri membuka halaman baru (abaikan bila pertama).
        internal static void SisipBlok(Document doc, int pos, List<Dictionary<string, object>> blok)
        {
            Selection sel = App().Selection;
            sel.SetRange(pos, pos);
            bool pendingBreak = false;
            foreach (Dictionary<string, object> it in blok)
            {
                string toc = GS(it, "toc", null);
                if (toc != null)
                {
                    // DAFTAR TABEL: TOC \t "Keterangan,1" membaca paragraf ber-gaya
                    // Keterangan (caption paritas template) — field \c "Table" lama tak
                    // menemukan apa pun karena caption model teks polos tanpa SEQ.
                    string code = toc == "tabel"
                        ? " TOC \\t \"Keterangan,1\" \\h \\z "
                        : " TOC \\o \"1-3\" \\h \\z \\u ";
                    Range fr = doc.Range(sel.Start, sel.Start);
                    Field f = fr.Fields.Add(fr, (WdFieldType)WdFieldEmpty, code, true);
                    try { f.Update(); } catch { }
                    sel.SetRange(f.Result.End, f.Result.End);
                    pendingBreak = false;
                    continue;
                }
                string teks = GS(it, "teks", "");
                bool center = GB(it, "center", false);
                bool bold = GB(it, "bold", false);
                bool hang = GB(it, "hang", false);
                int size = GI(it, "size", 12);
                bool pageBreak = GB(it, "pageBreak", false);
                int heading = GI(it, "heading", 0);
                bool mulaiHalaman = GB(it, "mulaiHalaman", false);

                bool pertamaBaris = true;
                // Pecah menjadi segmen: run baris berpipa (≥2 baris) → tabel Tridinanti
                // di posisi kini; sisanya paragraf teks seperti biasa. Baris kosong
                // tetap paragraf kosong (Struktur teks lama tak berubah).
                List<List<string>> segmen = new List<List<string>>();
                List<bool> segTabel = new List<bool>();
                List<string> kini = new List<string>();
                bool modeTabel = false;
                foreach (string b in teks.Split(new char[] { '\n' }))
                {
                    string satu = b.TrimEnd('\r');
                    bool pipa = BarisPipa(satu);
                    if (kini.Count == 0) modeTabel = pipa;
                    else if (pipa != modeTabel)
                    {
                        segmen.Add(kini); segTabel.Add(modeTabel);
                        kini = new List<string>(); modeTabel = pipa;
                    }
                    kini.Add(satu);
                }
                if (kini.Count > 0) { segmen.Add(kini); segTabel.Add(modeTabel); }

                for (int si = 0; si < segmen.Count; si++)
                {
                    if (segTabel[si] && SisipTabelDariPipa(doc, sel, segmen[si]))
                    {
                        pertamaBaris = false;
                        continue;
                    }
                    foreach (string rawSatu in segmen[si])
                    {
                        string satu = (rawSatu ?? "").TrimEnd('\r', '\n');
                        // Bersihkan spasi kosong antar paragraf (tidak boleh ada baris kosong tambahan)
                        if (string.IsNullOrEmpty(satu.Trim()) && !pageBreak) continue;

                        if (satu.Length > 0) sel.TypeText(satu);
                        sel.TypeParagraph();
                        Paragraph pp = doc.Range(sel.Start - 1, sel.Start - 1).Paragraphs[1];
                        if (heading > 0) TerapkanHeading(pp, heading);
                        FormatParagraf(pp.Range, size, bold, center, hang);
                        
                        // Deteksi Judul Sub-Bab dalam teks (misal: "1.1 Latar Belakang"):
                        // Wajib FirstLineIndent = 0 cm (tidak menjorok ke dalam), Bold, Left.
                        if (AdalahJudulSubBab(satu))
                        {
                            pp.Range.Font.Bold = -1;
                            pp.Range.ParagraphFormat.Alignment = WdParagraphAlignment.wdAlignParagraphLeft;
                            pp.Range.ParagraphFormat.FirstLineIndent = 0;
                            pp.Range.ParagraphFormat.SpaceBefore = 12;
                            pp.Range.ParagraphFormat.SpaceAfter = 6;
                            pp.Range.ParagraphFormat.LineSpacingRule = WdLineSpacing.wdLineSpaceSingle;
                        }
                        // Deteksi Judul Tabel dalam teks:
                        else if (AdalahCaptionTabel(satu))
                        {
                            PastikanGayaKeterangan(doc);
                            object oG = "Keterangan";
                            pp.set_Style(ref oG);
                            pp.Range.Font.Name = "Times New Roman";
                            pp.Range.Font.Size = 12;
                            pp.Range.Font.Bold = -1;
                            pp.Range.Font.Color = 0;
                            pp.Range.ParagraphFormat.Alignment = WdParagraphAlignment.wdAlignParagraphCenter;
                            pp.Range.ParagraphFormat.SpaceBefore = 6;
                            pp.Range.ParagraphFormat.SpaceAfter = 0;
                            pp.Range.ParagraphFormat.LineSpacingRule = WdLineSpacing.wdLineSpaceSingle;
                            pp.Range.ParagraphFormat.FirstLineIndent = 0;
                        }
                        // Cek apakah ini baris Keterangan Sumber tabel: "Sumber: ..."
                        // Wajib jarak antar tabel dan sumber tabel = 0 pt.
                        else if (AdalahSumberTabel(satu))
                        {
                            pp.Range.Font.Size = 10;
                            pp.Range.ParagraphFormat.Alignment = WdParagraphAlignment.wdAlignParagraphLeft;
                            pp.Range.ParagraphFormat.FirstLineIndent = 0;
                            pp.Range.ParagraphFormat.LineSpacingRule = WdLineSpacing.wdLineSpaceSingle;
                            pp.Range.ParagraphFormat.SpaceBefore = 0; // Jarak 0 dari tabel
                            pp.Range.ParagraphFormat.SpaceAfter = 6;
                        }
                        else
                        {
                            // Deteksi daftar bernomor (misal: 1., 2., a., b., dll.):
                            // Tidak boleh menjorok (LeftIndent awal = 0 cm) dan baris kedua
                            // wajib rata dengan awal kalimat baris pertama (Hanging Indent).
                            float hangOffset;
                            if (AdalahDaftarBernomor(satu, out hangOffset))
                            {
                                pp.Range.ParagraphFormat.LeftIndent = hangOffset;
                                pp.Range.ParagraphFormat.FirstLineIndent = -hangOffset;
                            }
                        }
                        // Heading non-center rata kiri — justify hanya untuk isi teks.
                        if (heading > 0 && !center) pp.Range.ParagraphFormat.Alignment = WdParagraphAlignment.wdAlignParagraphLeft;
                        if (pendingBreak)
                        {
                            pp.Range.ParagraphFormat.PageBreakBefore = -1;
                            pendingBreak = false;
                        }
                        // mulaiHalaman: paragraf pertama item membuka halaman baru (paritas
                        // Mantra: judul bab selalu diawal halaman); di posisi 0 tak berlaku.
                        if (mulaiHalaman && pertamaBaris && pp.Range.Start > 0) pp.Range.ParagraphFormat.PageBreakBefore = -1;
                        pertamaBaris = false;
                    }
                }
                if (pageBreak) pendingBreak = true;
            }
        }

        // sisip {posisi:'kursor'|'awal', blok:[...]}
        static object Sisip(string posisi, List<Dictionary<string, object>> blok)
        {
            Document doc = Doc();
            int pos = posisi == "awal" ? 0 : App().Selection.Start;
            SisipBlok(doc, pos, blok);
            return new { ok = true };
        }

        // sisipSub {label, judul, blok} — bila judul sudah ada di dokumen, isi disisipkan
        // tepat setelah judulnya; kalau belum ada, judul+isi disisipkan di posisi kursor.
        static object SisipSub(string label, string judul, List<Dictionary<string, object>> blok)
        {
            Document doc = Doc();
            int idx = CariJudul(doc, label);
            if (idx >= 0)
            {
                int pos = Math.Min(doc.Paragraphs[idx].Range.End, doc.Content.End);
                SisipBlok(doc, pos, blok);
                return new { cara = "setelah-judul" };
            }
            // Paritas Mantra: judul sub-bab yang belum ada = Heading 2 (Judul 2) 12pt
            // tebal — otomatis jadi entri DAFTAR ISI (level 2).
            Dictionary<string, object> kepala = new Dictionary<string, object>();
            kepala["teks"] = judul;
            kepala["heading"] = 2;
            kepala["bold"] = true;
            kepala["size"] = 12;
            List<Dictionary<string, object>> gabung = new List<Dictionary<string, object>>();
            gabung.Add(kepala);
            gabung.AddRange(blok);
            SisipBlok(doc, App().Selection.Start, gabung);
            return new { cara = "kursor" };
        }

        // gantiDapus {baris:[teks,...]} — judul DAFTAR PUSTAKA dicari (termasuk "6. DAFTAR PUSTAKA"),
        // isi lama dihapus sampai judul bab/daftar berikutnya, lalu entri baru (gaya hanging)
        // disisipkan. Bila judul belum ada: judul+entri disisipkan di posisi kursor.
        internal static object GantiDapus(Document doc, List<Dictionary<string, object>> baris)
        {
            int n = doc.Paragraphs.Count;
            int idx = -1;
            for (int i = n; i >= 1; i--)
            {
                if (Regex.IsMatch(Util.Norm(TeksParagraf(doc, i)), @"^(?:\d{1,2}\.\s*)?daftar pustaka$")) { idx = i; break; }
            }
            List<Dictionary<string, object>> entri = new List<Dictionary<string, object>>();
            foreach (Dictionary<string, object> b in baris)
            {
                Dictionary<string, object> e = new Dictionary<string, object>(b);
                e["hang"] = true;
                e["size"] = 12;
                entri.Add(e);
            }
            if (idx >= 0)
            {
                int akhir = idx;
                for (int i = idx + 1; i <= n; i++)
                {
                    if (Regex.IsMatch(Util.Norm(TeksParagraf(doc, i)), @"^(bab\s+[ivx0-9]+|daftar\s|lampiran\b)")) break;
                    akhir = i;
                }
                int jumlah = akhir - idx;
                for (int i = akhir; i > idx; i--) doc.Paragraphs[i].Range.Delete();
                int pos = Math.Min(doc.Paragraphs[idx].Range.End, doc.Content.End);
                SisipBlok(doc, pos, entri);
                return new { ganti = jumlah };
            }
            Dictionary<string, object> kepala = new Dictionary<string, object>();
            kepala["teks"] = "DAFTAR PUSTAKA";
            kepala["bold"] = true;
            kepala["size"] = 14;
            kepala["center"] = true;
            List<Dictionary<string, object>> gabung = new List<Dictionary<string, object>>();
            gabung.Add(kepala);
            gabung.AddRange(entri);
            SisipBlok(doc, App().Selection.Start, gabung);
            return new { ganti = 0 };
        }

        // nomorHalaman {gaya:'rom'|'arab'} — footer bagian pertama, field PAGE
        static object NomorHalaman(string gaya)
        {
            Document doc = Doc();
            HeaderFooter foot = doc.Sections[1].Footers[(WdHeaderFooterIndex)WdHeaderFooterPrimary];
            foot.Range.Text = "";
            Range r = foot.Range;
            r.Collapse(WdCollapseDirection.wdCollapseStart);
            string kode = gaya == "rom" ? " PAGE \\* ROMAN \\* MERGEFORMAT " : " PAGE \\* MERGEFORMAT ";
            Field f = r.Fields.Add(r, (WdFieldType)WdFieldEmpty, kode, true);
            f.Update();
            foot.Range.ParagraphFormat.Alignment = WdParagraphAlignment.wdAlignParagraphCenter;
            return new { ok = true };
        }
    }
}
