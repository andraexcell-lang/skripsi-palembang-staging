using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using Microsoft.Office.Interop.Word;
using SkripsiPalembang.Addin;

namespace UjiKata
{
    // Uji engine jembatan (Proses/SisipBlok/GantiDapus) terhadap Word sungguhan,
    // tanpa add-in terdaftar: Koneksi.App diisi langsung, perintah dipanggil persis
    // seperti yang dikirim panel.html.
    public class Program
    {
        static int gagal = 0;

        static void Oke(string nama, bool kondisi, string info)
        {
            Console.WriteLine((kondisi ? "PASS " : "FAIL ") + nama + (info != null ? "  [" + info + "]" : ""));
            if (!kondisi) gagal++;
        }

        // bantu membangun dictionary data (mirip JSON panel)
        static Dictionary<string, object> Data(params object[] kv)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            for (int i = 0; i + 1 < kv.Length; i += 2) d[(string)kv[i]] = kv[i + 1];
            return d;
        }

        static string TeksPara(Document d, int i1)
        {
            return Util.Bersih(d.Paragraphs[i1].Range.Text);
        }

        static void Coba(string blok, Action a)
        {
            try { a(); }
            catch (Exception e) { Oke(blok, false, e.Message); }
        }

        [STAThread]
        public static int Main()
        {
            Application app = null;
            Document doc1 = null, doc2 = null;
            try
            {
                app = new Application();
                app.Visible = false;
                doc1 = app.Documents.Add();
                doc1.Content.Text =
                    "BARIS AWAL\r"
                    + "1.1 Latar Belakang Masalah\r"
                    + new string('x', 60) + "\r"
                    + "DAFTAR PUSTAKA\r"
                    + "Suyanto (2024). Metode Penelitian.\r"
                    + "BAB II TINJAUAN PUSTAKA\r"
                    + "Isi bab dua yang sudah terisi dengan panjang lebih dari empat puluh karakter.\r";

                Koneksi.App = app;

                // ---- A. pencocok judul (unit, port taskpane.js) ----
                Oke("cocokJudul: judul bernomor", Util.CocokJudul("1.1 Latar Belakang Masalah", "Latar Belakang Masalah"), null);
                Oke("cocokJudul: judul polos", Util.CocokJudul("Latar Belakang Masalah", "Latar Belakang Masalah"), null);
                Oke("cocokJudul: baris TOC ditolak", !Util.CocokJudul("1.1 Latar Belakang Masalah\t5", "Latar Belakang Masalah"), null);
                Oke("cocokJudul: paragraf isi ditolak",
                    !Util.CocokJudul("Masalah yang dibahas penelitian ini adalah Latar Belakang Masalah yang panjang sekali dan melewati batas seratus dua puluh", "Latar Belakang Masalah"), null);

                // ---- B. asap perintah ----
                Coba("Proses ping", delegate
                {
                    dynamic r = Jembatan.Proses("ping", Data());
                    Oke("Proses ping", r.versi == Util.Versi, r.versi + " / word " + r.word);
                });
                Coba("Proses baca", delegate
                {
                    dynamic r = Jembatan.Proses("baca", Data());
                    Oke("Proses baca", r.paragraf.Count > 0, "paragraf=" + r.paragraf.Count);
                });

                // ---- C. sisipSub: judul sudah ada -> isi setelah judul, gaya TNR rata kanan kiri ----
                Coba("sisipSub judul-ada", delegate
                {
                    doc1.Activate();
                    app.Selection.SetRange(0, 0);
                    dynamic r = Jembatan.Proses("sisipSub", Data(
                        "label", "Latar Belakang Masalah",
                        "judul", "1.1 Latar Belakang Masalah",
                        "blok", new object[] { Data("teks", "Isi sub-bab uji dari plugin.", "size", 12) }));
                    int idx = Jembatan.CariJudul(doc1, "Latar Belakang Masalah");
                    Oke("sisipSub: cara setelah-judul", r.cara == "setelah-judul" && idx > 0, "cara=" + r.cara + " idx=" + idx);
                    Oke("sisipSub: isi di paragraf sesudah judul", idx > 0 && TeksPara(doc1, idx + 1).Contains("Isi sub-bab uji"),
                        idx > 0 ? TeksPara(doc1, idx + 1) : "-");
                    if (idx > 0)
                    {
                        Range ip = doc1.Paragraphs[idx + 1].Range;
                        Oke("sisipSub: gaya isi (TNR + justify)",
                            ip.Font.Name == "Times New Roman"
                            && ip.ParagraphFormat.Alignment == WdParagraphAlignment.wdAlignParagraphJustify,
                            ip.Font.Name + " / " + ip.ParagraphFormat.Alignment);
                    }
                });

                // ---- D. sisip di kursor saat seleksi AKTIF (teks terpilih tak boleh hilang) ----
                Coba("sisip kursor", delegate
                {
                    doc1.Activate();
                    int i0 = doc1.Content.Text.IndexOf("BARIS AWAL");
                    app.Selection.SetRange(i0, i0 + "BARIS AWAL".Length);
                    Jembatan.Proses("sisip", Data("posisi", "kursor",
                        "blok", new object[] { Data("teks", "SISIPAN UJI", "size", 12) }));
                    string isi = doc1.Content.Text;
                    Oke("sisip kursor: teks masuk & seleksi asli utuh",
                        isi.Contains("SISIPAN UJI") && isi.Contains("BARIS AWAL"), null);
                });

                // ---- E. sisipSub: judul belum ada -> judul+isi di kursor ----
                Coba("sisipSub judul-baru", delegate
                {
                    doc1.Activate();
                    app.Selection.SetRange(doc1.Content.End - 1, doc1.Content.End - 1);
                    dynamic r = Jembatan.Proses("sisipSub", Data(
                        "label", "Topik Yang Belum Pernah Ada",
                        "judul", "Topik Yang Belum Pernah Ada",
                        "blok", new object[] { Data("teks", "Isi untuk topik baru.", "size", 12) }));
                    string isi = doc1.Content.Text;
                    int jml = 0, p = 0;
                    while ((p = isi.IndexOf("Topik Yang Belum Pernah Ada", p)) >= 0) { jml++; p += 5; }
                    Oke("sisipSub: cara kursor + judul dibuat", r.cara == "kursor" && jml == 1,
                        "cara=" + r.cara + " jumlah judul=" + jml);
                    Oke("sisipSub: isi topik baru ikut masuk", isi.Contains("Isi untuk topik baru."), null);
                    int idx2 = Jembatan.CariJudul(doc1, "Topik Yang Belum Pernah Ada");
                    if (idx2 > 0)
                    {
                        Range hp = doc1.Paragraphs[idx2].Range;
                        Oke("sisipSub: judul baru Heading-2 12pt",
                            hp.Font.Bold == -1 && hp.Font.Size == 12
                            && hp.ParagraphFormat.OutlineLevel == WdOutlineLevel.wdOutlineLevel2,
                            "bold=" + hp.Font.Bold + " size=" + hp.Font.Size + " outline=" + hp.ParagraphFormat.OutlineLevel);
                    }
                });

                // ---- F. gantiDapus: siklus penuh ----
                Coba("gantiDapus", delegate
                {
                    doc1.Activate();
                    app.Selection.SetRange(0, 0);
                    dynamic r = Jembatan.Proses("gantiDapus", Data("baris", new object[] {
                        Data("teks", "Enim (2024). Referensi baru."),
                        Data("teks", "Kedua (2023). Referensi kedua.") }));
                    string isi = doc1.Content.Text;
                    Oke("gantiDapus: jumlah entri lama dilaporkan", r.ganti == 1, "ganti=" + r.ganti);
                    Oke("gantiDapus: entri lama hilang", !isi.Contains("Suyanto (2024)"), null);
                    Oke("gantiDapus: entri baru masuk", isi.Contains("Referensi baru") && isi.Contains("Referensi kedua."), null);
                    Oke("gantiDapus: BAB II utuh", isi.Contains("BAB II TINJAUAN PUSTAKA"), null);
                    int jmlDapus = 0;
                    for (int i = 1; i <= doc1.Paragraphs.Count; i++)
                        if (Regex.IsMatch(Util.Norm(TeksPara(doc1, i)), @"^(?:\d{1,2}\.\s*)?daftar pustaka$")) jmlDapus++;
                    Oke("gantiDapus: judul tidak dobel", jmlDapus == 1, "jumlah=" + jmlDapus);
                    int iBaru = -1;
                    for (int i = 1; i <= doc1.Paragraphs.Count; i++)
                        if (TeksPara(doc1, i).Contains("Referensi baru")) { iBaru = i; break; }
                    if (iBaru > 0)
                    {
                        Range hp = doc1.Paragraphs[iBaru].Range;
                        Oke("gantiDapus: hanging 720 twips",
                            hp.ParagraphFormat.LeftIndent == 36 && hp.ParagraphFormat.FirstLineIndent == -36,
                            hp.ParagraphFormat.LeftIndent + "/" + hp.ParagraphFormat.FirstLineIndent);
                        Oke("gantiDapus: gaya entri TNR",
                            hp.Font.Name == "Times New Roman" && hp.Font.Size == 12, hp.Font.Name + " " + hp.Font.Size);
                    }
                    else Oke("gantiDapus: entri baru ditemukan", false, "tidak ada");
                });

                // ---- G. engine cover di dokumen kedua (bersih) ----
                doc2 = app.Documents.Add();
                Coba("cover", delegate
                {
                    doc2.Activate();
                    Jembatan.Proses("sisip", Data("posisi", "awal", "blok", new object[] {
                        Data("teks", "SAMPUL UJI", "center", true, "bold", true, "size", 14),
                        Data("teks", "", "pageBreak", true),
                        Data("teks", "Nama Penulis", "center", true, "size", 12),
                        Data("teks", "Paragraf isi rata kanan kiri.", "size", 12)
                    }));
                    Oke("cover: urutan paragraf",
                        TeksPara(doc2, 1).Contains("SAMPUL UJI") && TeksPara(doc2, 3).Contains("Nama Penulis")
                        && TeksPara(doc2, 4).Contains("rata kanan kiri"),
                        "1=[" + TeksPara(doc2, 1) + "] 3=[" + TeksPara(doc2, 3) + "] 4=[" + TeksPara(doc2, 4) + "]");
                    Range c1 = doc2.Paragraphs[1].Range;
                    Oke("cover: gaya judul (TNR 14 tebal center)",
                        c1.Font.Name == "Times New Roman" && c1.Font.Size == 14 && c1.Font.Bold == -1
                        && c1.ParagraphFormat.Alignment == WdParagraphAlignment.wdAlignParagraphCenter,
                        c1.Font.Name + " " + c1.Font.Size + " bold=" + c1.Font.Bold + " " + c1.ParagraphFormat.Alignment);
                    Range c3 = doc2.Paragraphs[3].Range;
                    Oke("cover: page break sebelum paragraf ketiga",
                        c3.ParagraphFormat.PageBreakBefore != 0, "pb=" + c3.ParagraphFormat.PageBreakBefore);
                    Range c4 = doc2.Paragraphs[4].Range;
                    Oke("cover: isi rata kanan kiri",
                        c4.ParagraphFormat.Alignment == WdParagraphAlignment.wdAlignParagraphJustify,
                        c4.ParagraphFormat.Alignment.ToString());
                });

                // ---- H. field DAFTAR ISI & DAFTAR TABEL ----
                Coba("TOC", delegate
                {
                    doc2.Activate();
                    app.Selection.SetRange(doc2.Content.End - 1, doc2.Content.End - 1);
                    Jembatan.Proses("sisip", Data("posisi", "kursor", "blok", new object[] {
                        Data("teks", "DAFTAR ISI", "center", true, "bold", true, "size", 14),
                        Data("toc", "isi"),
                        Data("teks", "DAFTAR TABEL", "center", true, "bold", true, "size", 14),
                        Data("toc", "tabel")
                    }));
                    string instr = "";
                    for (int i = 1; i <= doc2.Fields.Count; i++) instr += doc2.Fields[i].Code.Text + " | ";
                    Oke("TOC: dua field TOC terpasang", doc2.Fields.Count >= 2 && instr.Contains("TOC"),
                        "jumlah=" + doc2.Fields.Count + " [" + instr.Trim() + "]");
                });

                // ---- I. nomor halaman romawi via perintah ----
                Coba("nomorHalaman", delegate
                {
                    doc1.Activate();
                    Jembatan.Proses("nomorHalaman", Data("gaya", "rom"));
                    HeaderFooter ft = doc1.Sections[1].Footers[WdHeaderFooterIndex.wdHeaderFooterPrimary];
                    Oke("nomorHalaman romawi: field PAGE di footer", ft.Range.Fields.Count >= 1,
                        "fields=" + ft.Range.Fields.Count);
                });

                // ---- J. uji format halaman & tabel ----
                Coba("formatHalamanDanTabel", delegate
                {
                    doc2.Activate();
                    Jembatan.Proses("aturHalaman", new Dictionary<string, object>());
                    PageSetup ps = doc2.PageSetup;
                    Oke("aturHalaman: A4 & margin 4-4-3-3",
                        ps.PaperSize == WdPaperSize.wdPaperA4 &&
                        Math.Abs(ps.TopMargin - 113.39f) < 1.0f &&
                        Math.Abs(ps.LeftMargin - 113.39f) < 1.0f &&
                        Math.Abs(ps.BottomMargin - 85.04f) < 1.0f &&
                        Math.Abs(ps.RightMargin - 85.04f) < 1.0f,
                        "top=" + ps.TopMargin + " left=" + ps.LeftMargin + " bottom=" + ps.BottomMargin + " right=" + ps.RightMargin);

                    // Sisipkan tabel dan baris sumber
                    app.Selection.SetRange(doc2.Content.End - 1, doc2.Content.End - 1);
                    Jembatan.Proses("sisip", Data("posisi", "kursor", "blok", new object[] {
                        Data("teks", "Tabel 1.1 Sampel Data", "center", true, "bold", true, "size", 12),
                        Data("teks", "| No | Nama | Nilai |\n|---|---|---|\n| 1 | Budi | 90 |\n| 2 | Siti | 95 |"),
                        Data("teks", "Sumber: BPS (2026)")
                    }));
                    Table tbl = doc2.Tables[1];
                    Oke("tabel: ukuran sel 11pt", tbl.Range.Font.Size == 11, "size=" + tbl.Range.Font.Size);
                    Oke("tabel: border solid 0.5pt", tbl.Borders[WdBorderType.wdBorderTop].LineWidth == WdLineWidth.wdLineWidth050pt, "lw=" + tbl.Borders[WdBorderType.wdBorderTop].LineWidth);

                    int cnt = doc2.Paragraphs.Count;
                    string strSumber = "";
                    Paragraph pSumber = null;
                    for (int p = cnt; p >= 1; p--)
                    {
                        string txt = Util.Bersih(doc2.Paragraphs[p].Range.Text);
                        if (txt.Contains("Sumber:")) { pSumber = doc2.Paragraphs[p]; strSumber = txt; break; }
                    }
                    Oke("sumber: font 10pt", pSumber != null && pSumber.Range.Font.Size == 10, "p=" + (pSumber == null ? "null" : pSumber.Range.Font.Size.ToString()) + " txt=" + strSumber);
                    Oke("sumber: spaceBefore 0pt", pSumber != null && pSumber.Range.ParagraphFormat.SpaceBefore == 0, "sb=" + (pSumber == null ? "null" : pSumber.Range.ParagraphFormat.SpaceBefore.ToString()));

                    // Uji tata letak Bab dua baris & deteksi sub-bab first line indent = 0
                    app.Selection.SetRange(doc2.Content.End - 1, doc2.Content.End - 1);
                    Jembatan.Proses("sisip", Data("posisi", "kursor", "blok", new object[] {
                        Data("teks", "BAB I\vPENDAHULUAN", "center", true, "bold", true, "size", 14, "heading", 1),
                        Data("teks", "1.1 Latar Belakang Masalah\n\nIni adalah paragraf isi pertama yang harus menjorok ke dalam.\n\nIni adalah paragraf isi kedua tanpa baris kosong pemisah.")
                    }));

                    int idxBab = Jembatan.CariJudul(doc2, "PENDAHULUAN");
                    Oke("bab: ditemukan", idxBab > 0, "idx=" + idxBab);
                    if (idxBab > 0)
                    {
                        Paragraph pB = doc2.Paragraphs[idxBab];
                        Oke("bab: teks memuat BAB I dan PENDAHULUAN", pB.Range.Text.Contains("BAB I") && pB.Range.Text.Contains("PENDAHULUAN"), "txt=" + pB.Range.Text);
                    }

                    int idxSub = Jembatan.CariJudul(doc2, "Latar Belakang Masalah");
                    Oke("sub-bab: ditemukan", idxSub > 0, "idx=" + idxSub);
                    if (idxSub > 0)
                    {
                        Paragraph pSub = doc2.Paragraphs[idxSub];
                        Oke("sub-bab: first line indent 0cm", pSub.Range.ParagraphFormat.FirstLineIndent == 0, "ind=" + pSub.Range.ParagraphFormat.FirstLineIndent);
                        Paragraph pIsi = doc2.Paragraphs[idxSub + 1];
                        Oke("isi: first line indent 36pt (1.27cm)", pIsi.Range.ParagraphFormat.FirstLineIndent == 36, "ind=" + pIsi.Range.ParagraphFormat.FirstLineIndent);

                        // Uji penomoran daftar bernomor hanging indent
                        app.Selection.SetRange(doc2.Content.End - 1, doc2.Content.End - 1);
                        Jembatan.Proses("sisip", Data("posisi", "kursor", "blok", new object[] {
                            Data("teks", "1. Ini butir pertama yang memiliki kalimat panjang sehingga baris kedua harus rata dengan awal kalimat baris pertama.\n2. Ini butir kedua bernomor.")
                        }));
                        int idxDaftar = doc2.Paragraphs.Count - 1;
                        Paragraph pDaf = doc2.Paragraphs[idxDaftar];
                        Oke("daftar bernomor: hanging indent", pDaf.Range.ParagraphFormat.FirstLineIndent < 0 && pDaf.Range.ParagraphFormat.LeftIndent > 0, "first=" + pDaf.Range.ParagraphFormat.FirstLineIndent + " left=" + pDaf.Range.ParagraphFormat.LeftIndent);
                    }
                });
            }
            catch (Exception e) { Oke("harness", false, e.ToString()); }
            finally
            {
                try { if (doc1 != null) doc1.Close(false); } catch { }
                try { if (doc2 != null) doc2.Close(false); } catch { }
                try { if (app != null) app.Quit(false); } catch { }
            }
            Console.WriteLine(gagal == 0 ? "SEMUA LULUS" : gagal + " GAGAL");
            return gagal;
        }
    }
}
