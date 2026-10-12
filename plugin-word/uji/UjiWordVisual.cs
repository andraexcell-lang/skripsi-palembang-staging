using System;
using System.Collections.Generic;
using Microsoft.Office.Interop.Word;
using SkripsiPalembang.Addin;

namespace TestWordVisual
{
    class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            Console.WriteLine("Memulai Uji Word...");
            Application app = null;
            Document doc = null;
            try
            {
                app = new Application();
                app.Visible = true; // Munculkan jendela Word agar terlihat
                doc = app.Documents.Add();

                // Hubungkan Koneksi.App agar Jembatan mengenali dokumen aktif
                Koneksi.App = app;

                // 1. Uji Atur Halaman A4 & Margin 4-4-3-3
                Jembatan.Proses("aturHalaman", new Dictionary<string, object>());
                Console.WriteLine("1. Atur Halaman A4 (4-4-3-3) selesai.");

                // 2. Buat simulasi konten multi-bab dengan blok data lengkap:
                // - Bab I (Judul dua baris BAB I \v PENDAHULUAN)
                // - Sub-bab 1.1 Latar Belakang (indent 0)
                // - Paragraf isi (Times New Roman 12, double spasi, first indent 1.27 cm, justified)
                // - Judul Tabel, Tabel, dan Sumber tabel (jarak 0)
                // - Sub-bab 1.2 Identifikasi Masalah
                // - Daftar bernomor butir (hanging indent 18 pt)
                // - Bab II (Judul dua baris BAB II \v TINJAUAN PUSTAKA)
                // - Sub-bab 2.1 Landasan Teori
                
                var blok = new List<Dictionary<string, object>>();

                // BAB I
                var bBab1 = new Dictionary<string, object>();
                bBab1["teks"] = "BAB I\vPENDAHULUAN";
                bBab1["heading"] = 1;
                bBab1["size"] = 14;
                bBab1["bold"] = true;
                bBab1["center"] = true;
                bBab1["pageBreak"] = false;
                blok.Add(bBab1);

                // Sub-bab 1.1
                var bSub11 = new Dictionary<string, object>();
                bSub11["teks"] = "1.1 Latar Belakang Masalah";
                blok.Add(bSub11);

                // Paragraf Isi Bab 1
                var bIsi1 = new Dictionary<string, object>();
                bIsi1["teks"] = "Perkembangan teknologi kecerdasan buatan pada era modern telah membawa transformasi mendasar dalam tata kelola administrasi akademik dan penulisan ilmiah. Berdasarkan data evaluasi terkini (Pratama, 2023), adopsi sistem digital terbukti meningkatkan akurasi serta efisiensi waktu penyusunan dokumen hingga 45%. Meskipun demikian, tantangan standardisasi format tetap menjadi perhatian utama institusi pendidikan tinggi.";
                blok.Add(bIsi1);

                // Judul Tabel
                var bTabelJudul = new Dictionary<string, object>();
                bTabelJudul["teks"] = "Tabel 1.1 Rekapitulasi Efisiensi Penulisan Ilmiah";
                blok.Add(bTabelJudul);

                // Tabel Markdown
                var bTabel = new Dictionary<string, object>();
                bTabel["tabel"] = new List<object>
                {
                    new List<object> { "No", "Indikator Efisiensi", "Tahun 2024", "Tahun 2025" },
                    new List<object> { "1", "Waktu Penyusunan (Hari)", "60", "28" },
                    new List<object> { "2", "Tingkat Kepatuhan Format (%)", "72%", "98%" }
                };
                blok.Add(bTabel);

                // Sumber Tabel
                var bTabelSumber = new Dictionary<string, object>();
                bTabelSumber["teks"] = "Sumber: Data primer diolah, (2026)";
                blok.Add(bTabelSumber);

                // Sub-bab 1.2
                var bSub12 = new Dictionary<string, object>();
                bSub12["teks"] = "1.2 Identifikasi Masalah";
                blok.Add(bSub12);

                // Paragraf pengantar 1.2
                var bIsi12 = new Dictionary<string, object>();
                bIsi12["teks"] = "Berdasarkan uraian latar belakang masalah di atas, beberapa permasalahan utama yang dapat diidentifikasi dalam penelitian ini adalah sebagai berikut:";
                blok.Add(bIsi12);

                // Butir bernomor 1
                var bButir1 = new Dictionary<string, object>();
                bButir1["teks"] = "1. Masih rendahnya pemahaman mahasiswa tingkat akhir terkait format baku penulisan karya ilmiah sesuai pedoman akademik yang berlaku di lingkungan kampus.";
                blok.Add(bButir1);

                // Butir bernomor 2
                var bButir2 = new Dictionary<string, object>();
                bButir2["teks"] = "2. Kurangnya integrasi antara perangkat pengolah kata dengan sistem validasi sitasi digital yang mutakhir dalam rentang waktu lima tahun terakhir.";
                blok.Add(bButir2);

                // BAB II (Pindah halaman otomatis)
                var bBab2 = new Dictionary<string, object>();
                bBab2["teks"] = "BAB II\vTINJAUAN PUSTAKA";
                bBab2["heading"] = 1;
                bBab2["size"] = 14;
                bBab2["bold"] = true;
                bBab2["center"] = true;
                bBab2["mulaiHalaman"] = true; // Buka di awal halaman baru
                blok.Add(bBab2);

                // Sub-bab 2.1
                var bSub21 = new Dictionary<string, object>();
                bSub21["teks"] = "2.1 Landasan Teori";
                blok.Add(bSub21);

                // Paragraf Isi Bab 2
                var bIsi21 = new Dictionary<string, object>();
                bIsi21["teks"] = "Teori efektivitas sistem informasi menekankan pentingnya kegunaan persepsian dan kemudahan persepsian sebagai determinan utama penerimaan teknologi. Sebagaimana dijelaskan oleh Wijaya (2024), keberhasilan integrasi alat bantu otomatisasi bergantung erat pada konsistensi tata letak antarmuka serta keandalan pemformatan dokumen.";
                blok.Add(bIsi21);

                var param = new Dictionary<string, object>();
                param["posisi"] = "kursor";
                param["blok"] = blok;

                Jembatan.Proses("sisip", param);
                Console.WriteLine("2. Penyisipan seluruh bab, sub-bab, tabel, dan daftar bernomor selesai.");

                // Verifikasi objek Word
                Console.WriteLine("\n--- VERIFIKASI LANGSUNG PADA DOKUMEN WORD ---");
                Console.WriteLine("Jumlah Paragraf: " + doc.Paragraphs.Count);

                for (int i = 1; i <= doc.Paragraphs.Count; i++)
                {
                    Paragraph p = doc.Paragraphs[i];
                    string txt = p.Range.Text.TrimEnd('\r', '\n', '\a');
                    if (string.IsNullOrEmpty(txt)) continue;

                    string info = string.Format("Par {0} [{1}]: Font={2} {3}pt, Bold={4}, Align={5}, LineSpacing={6}, FirstIndent={7}pt, LeftIndent={8}pt, SpaceBefore={9}pt, SpaceAfter={10}pt",
                        i,
                        txt.Length > 30 ? txt.Substring(0, 30) + "..." : txt,
                        p.Range.Font.Name,
                        p.Range.Font.Size,
                        p.Range.Font.Bold,
                        p.Range.ParagraphFormat.Alignment,
                        p.Range.ParagraphFormat.LineSpacingRule,
                        p.Range.ParagraphFormat.FirstLineIndent,
                        p.Range.ParagraphFormat.LeftIndent,
                        p.Range.ParagraphFormat.SpaceBefore,
                        p.Range.ParagraphFormat.SpaceAfter
                    );
                    Console.WriteLine(info);
                }

                // Simpan salinan dokumen hasil uji ke folder publik agar pengguna bisa mengeceknya
                string savePath = @"C:\Users\user\Documents\Proyek Bawaan\Hasil_Uji_Dokumen_Skripsi.docx";
                doc.SaveAs2(savePath);
                Console.WriteLine("\nDokumen hasil uji berhasil disimpan ke: " + savePath);
            }
            catch (Exception ex)
            {
                Console.WriteLine("ERR: " + ex.ToString());
            }
            finally
            {
                if (doc != null)
                {
                    // Jangan ditutup agar user bisa melihat dokumen di Word yang sedang terbuka jika mau
                }
            }
        }
    }
}
