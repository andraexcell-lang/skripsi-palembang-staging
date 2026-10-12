using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Office.Interop.Word;
using Extensibility;           // IDTExtensibility2 + ext_ConnectMode/ext_DisconnectMode (PIA, di-embed)
using Microsoft.Office.Core;   // IRibbonExtensibility (PIA OFFICE.DLL, di-embed)

namespace SkripsiPalembang.Addin
{
    // Interface COM resmi (Extensibility.dll + OFFICE.DLL) di-EMBED ke assembly
    // lewat /link (Embed Interop Types): atribut Guid/InterfaceType/DispId persis
    // definisi Microsoft — dulu dideklarasikan manual dan menyebabkan Word crash
    // (vtable IUnknown vs dual + IID ribbon salah). Kelas memakai pola template
    // COM add-in Visual Studio: ClassInterface AutoDual, callback via IDispatch.
    [ComVisible(true)]
    [Guid(Koneksi.ClassGuid)]
    [ClassInterface(ClassInterfaceType.AutoDual)]
    public class Koneksi : IDTExtensibility2, IRibbonExtensibility, Microsoft.Office.Core.ICustomTaskPaneConsumer
    {
        public const string ClassGuid = "6F9B2E7A-1C4D-4A85-9E3F-7B2D8C5A0146";

        public Koneksi() { Util.Log("ctor Koneksi"); }

        // Akses aplikasi Word dari jembatan pesan panel (dipanggil di UI thread yang sama)
        internal static Microsoft.Office.Interop.Word.Application App;

        PanelJendela _panel;            // fallback: jendela terpisah
        Microsoft.Office.Core.ICTPFactory _ctpFactory;   // pabrik CTP dari Office (pola kompetitor)
        Microsoft.Office.Core.CustomTaskPane _ctp;        // panel di dalam jendela Word
        int _ctpHwnd;                                     // hwnd jendela induk tempat _ctp dibuat
        object _ribbon;

        // Namespace 2009/07 (Office 2010+) — tab TabHome (Beranda / Home).
        // Letak di samping group Add-in / Pengeditan di tab Beranda (paritas Mantra Riset).
        const string RibbonXmlTeks =
            "<customUI xmlns='http://schemas.microsoft.com/office/2009/07/customui'>" +
            "<ribbon><tabs>" +
            "<tab idMso='TabHome'>" +
            "<group id='grpSkripsiPalembang' label='Skripsi Palembang'>" +
            "<button id='btnBukaPanel' label='Buka Panel' size='large' imageMso='TableInsertDialogWord'" +
            " onAction='BukaPanel'" +
            " screentip='Buka panel Skripsi Palembang'" +
            " supertip='Tulis sub-bab, sampul, daftar isi, dan daftar pustaka langsung di dokumen.' />" +
            "<button id='btnAturHalaman' label='Atur Halaman' size='large' imageMso='PageSetupPageDialog'" +
            " onAction='AturHalaman'" +
            " screentip='Format Halaman A4 (4-4-3-3 cm)'" +
            " supertip='Mengatur ukuran kertas A4 dan margin Atas 4cm, Kiri 4cm, Bawah 3cm, Kanan 3cm.' />" +
            "<button id='btnUjiSisip' label='Uji Sisip' size='large' imageMso='PasteTextOnly'" +
            " onAction='UjiSisip'" +
            " screentip='Sisip teks uji'" +
            " supertip='Menyisipkan satu paragraf uji coba di posisi kursor.' />" +
            "</group></tab></tabs></ribbon></customUI>";

        // ---- IDTExtensibility2 ----
        public void OnConnection(object Application, ext_ConnectMode ConnectMode, object AddInInst, ref Array Custom)
        {
            Util.Log("OnConnection dipanggil, mode=" + ConnectMode);
            try
            {
                App = (Microsoft.Office.Interop.Word.Application)Application;
                Util.Log("OnConnection, Word " + App.Version);
            }
            catch (Exception e) { Util.Log("OnConnection gagal: " + e.Message); }
        }

        public void OnDisconnection(ext_DisconnectMode RemoveMode, ref Array Custom)
        {
            Util.Log("OnDisconnection (" + RemoveMode + ")");
            TutupPanel();
            App = null;
        }

        public void OnAddInsUpdate(ref Array Custom) { }
        public void OnStartupComplete(ref Array Custom) { }

        // Dipanggil Office bila add-in mengimplementasi ICustomTaskPaneConsumer —
        // pabrik CTP dipakai agar panel tampil DI DALAM jendela Word sebagai task
        // pane, sama seperti kompetitor (pola terverifikasi via analisis statis
        // MantraAddin.dll: ICustomTaskPaneConsumer + CreateCTP(ProgIdPanelControl)).
        public void CTPFactoryAvailable(Microsoft.Office.Core.ICTPFactory CTPFactoryInst)
        {
            Util.Log("CTPFactoryAvailable — pabrik task pane diterima Word");
            _ctpFactory = CTPFactoryInst;
        }

        public void OnBeginShutdown(ref Array Custom)
        {
            TutupPanel();
        }

        void TutupPanel()
        {
            try
            {
                if (_ctp != null)
                {
                    _ctp.Visible = false;
                    _ctp = null;
                    _ctpHwnd = 0;
                }
                if (_panel != null && !_panel.IsDisposed)
                {
                    if (_panel.InvokeRequired) _panel.BeginInvoke(new MethodInvoker(delegate { _panel.Close(); }));
                    else _panel.Close();
                }
            }
            catch (Exception e) { Util.Log("TutupPanel: " + e.Message); }
        }

        // ---- IRibbonExtensibility ----
        public string GetCustomUI(string RibbonID)
        {
            Util.Log("GetCustomUI dipanggil: " + RibbonID);
            return RibbonXmlTeks;
        }

        // ---- Callback ribbon (lewat IDispatch / AutoDual) ----
        public void OnLoad(object ribbonUI)
        {
            _ribbon = ribbonUI;
            Util.Log("Ribbon onload");
        }

        public void BukaPanel(object control)
        {
            try
            {
                // Utamakan Custom Task Pane (pabrik CTP Office) — panel tampil
                // di dalam jendela Word; bila pabrik tak ada, jendela terpisah.
                if (_ctpFactory != null)
                {
                    // CTP menempel pada SATU jendela Word. Bila jendela induknya
                    // sudah tertutup (mis. dokumen ditutup/diganti), _ctp jadi
                    // YATIM: objeknya masih ada tapi tak pernah tampil lagi.
                    // Deteksi via hwnd: bila jendela aktif berbeda, lepas CTP lama.
                    int hwndAktif = 0;
                    try { if (App.Documents.Count > 0) hwndAktif = App.ActiveWindow.Hwnd; } catch { }
                    if (_ctp != null && _ctpHwnd != 0 && hwndAktif != 0 && hwndAktif != _ctpHwnd)
                    {
                        Util.Log("CTP lama yatim (induk " + _ctpHwnd + " != aktif " + hwndAktif + ") — dibuat ulang");
                        try { _ctp.Visible = false; } catch { }
                        _ctp = null;
                        _ctpHwnd = 0;
                    }
                    if (_ctp == null) _ctp = CobaBuatCtp();
                    if (_ctp != null)
                    {
                        _ctp.Visible = true;
                        return;
                    }
                }
                if (_panel == null || _panel.IsDisposed) _panel = new PanelJendela();
                _panel.Tampilkan();
            }
            catch (Exception e)
            {
                Util.Log("BukaPanel: " + e.Message);
                // Fallback: jendela terpisah bila CTP gagal
                try
                {
                    if (_panel == null || _panel.IsDisposed) _panel = new PanelJendela();
                    _panel.Tampilkan();
                }
                catch (Exception e2) { Util.Log("BukaPanel fallback: " + e2.Message); }
            }
        }

        // Membuat task pane via pabrik CTP. Argumen ke-3 CreateCTP = "jendela induk"
        // dan WAJIB valid (null ditolak Word: "Jendela induk yang diminta tidak
        // valid"). Coba beberapa kandidat sampai pabrik menerima; kegagalan semua =
        // kembali null → caller memakai jendela terpisah.
        Microsoft.Office.Core.CustomTaskPane CobaBuatCtp()
        {
            var kandidat = new System.Collections.Generic.List<System.Collections.Generic.KeyValuePair<string, object>>();
            try { if (App.Documents.Count > 0) kandidat.Add(new System.Collections.Generic.KeyValuePair<string, object>("ActiveWindow", App.ActiveWindow)); } catch { }
            try { if (App.Documents.Count > 0) kandidat.Add(new System.Collections.Generic.KeyValuePair<string, object>("ActiveDocument.ActiveWindow", App.ActiveDocument.ActiveWindow)); } catch { }
            try { kandidat.Add(new System.Collections.Generic.KeyValuePair<string, object>("Application", App)); } catch { }
            try { if (App.Documents.Count > 0) kandidat.Add(new System.Collections.Generic.KeyValuePair<string, object>("ActiveWindow.Hwnd", App.ActiveWindow.Hwnd)); } catch { }

            foreach (System.Collections.Generic.KeyValuePair<string, object> kv in kandidat)
            {
                try
                {
                    Microsoft.Office.Core.CustomTaskPane ctp =
                        _ctpFactory.CreateCTP(PanelKontrol.ProgIdCtp, "Skripsi Palembang", kv.Value);
                    Util.Log("CTP dibuat, jendela induk=" + kv.Key);
                    // Lebar 360 pt (≈12,7 cm) — diset ulang tiap panel dibuka agar
                    // konsisten (paritas pola Mantra yang hardcode set_Width(360)).
                    try { ctp.Width = 360; } catch (Exception eW) { Util.Log("set_Width 360 gagal: " + eW.Message); }
                    // Catat hwnd jendela induk agar BukaPanel bisa mendeteksi CTP
                    // yatim (jendela induk sudah tertutup → tak bisa tampil lagi).
                    try { _ctpHwnd = App.ActiveWindow.Hwnd; } catch { _ctpHwnd = 0; }
                    return ctp;
                }
                catch (Exception e) { Util.Log("CreateCTP induk=" + kv.Key + " gagal: " + e.Message); }
            }
            return null;
        }

        public void AturHalaman(object control)
        {
            try
            {
                if (App == null || App.Documents.Count == 0)
                {
                    MessageBox.Show("Buka atau buat dokumen Word dulu.", "Skripsi Palembang");
                    return;
                }
                Jembatan.AturHalamanA4(App.ActiveDocument);
                MessageBox.Show("Halaman berhasil diatur ke ukuran A4 dengan margin 4-4-3-3 cm.", "Skripsi Palembang");
            }
            catch (Exception e)
            {
                Util.Log("AturHalaman: " + e.Message);
                MessageBox.Show("Gagal mengatur halaman: " + e.Message, "Skripsi Palembang");
            }
        }

        public void UjiSisip(object control)
        {
            try
            {
                if (App == null || App.Documents.Count == 0)
                {
                    MessageBox.Show("Buka atau buat dokumen Word dulu.", "Skripsi Palembang");
                    return;
                }
                Selection sel = App.Selection;
                sel.TypeText("Teks uji dari plugin Skripsi Palembang.");
                sel.TypeParagraph();
                Util.Log("UjiSisip ok");
            }
            catch (Exception e) { Util.Log("UjiSisip: " + e.Message); }
        }
    }
}
