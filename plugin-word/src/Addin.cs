using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Office.Interop.Word;

namespace SkripsiPalembang.Addin
{
    public enum ext_ConnectMode
    {
        ext_cm_AfterStartup = 0,
        ext_cm_Startup = 1,
        ext_cm_External = 2,
        ext_cm_OnDemand = 3,
        ext_cm_CommandLine = 4
    }

    public enum ext_DisconnectMode
    {
        ext_dm_HostShutdown = 0,
        ext_dm_UserClosed = 1,
        ext_dm_SolutionClosed = 2,
        ext_dm_Disconnected = 3
    }

    // IDTExtensibility2 — IID standar Office {B65AD801-ABAF-11D0-BB8B-00A0C90F2744}
    // Dideklarasikan manual (urutan vtable: OnConnection, OnDisconnect, OnAddInsUpdate,
    // OnStartupComplete, OnBeginShutdown) supaya tidak bergantung pada tools VSTO.
    [Guid("B65AD801-ABAF-11D0-BB8B-00A0C90F2744")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IDTExtensibility2
    {
        void OnConnection(object Application, ext_ConnectMode ConnectMode, object AddInInst, ref Array Custom);
        void OnDisconnection(ext_DisconnectMode RemoveMode, ref Array Custom);
        void OnAddInsUpdate(ref Array Custom);
        void OnStartupComplete(ref Array Custom);
        void OnBeginShutdown(ref Array Custom);
    }

    // IRibbonExtensibility — IID standar Office {0006F930-0000-0000-C000-000000000046}.
    // Hanya GetCustomUI pada vtable; callback (onAction/onLoad) dipanggil lewat
    // IDispatch kelas ini (ClassInterface AutoDual).
    [Guid("0006F930-0000-0000-C000-000000000046")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IRibbonExtensibility
    {
        void GetCustomUI(string RibbonID, out string RibbonXml);
    }

    [ComVisible(true)]
    [Guid(Koneksi.ClassGuid)]
    [ClassInterface(ClassInterfaceType.AutoDual)]
    public class Koneksi : IDTExtensibility2, IRibbonExtensibility
    {
        public const string ClassGuid = "6F9B2E7A-1C4D-4A85-9E3F-7B2D8C5A0146";

        // Akses aplikasi Word dari jembatan pesan panel (dipanggil di UI thread yang sama)
        internal static Microsoft.Office.Interop.Word.Application App;

        Panel _panel;
        object _ribbon;

        const string RibbonXmlTeks =
            "<customUI xmlns=\"http://schemas.openxmlformats.org/office/2006/01/customui\" onLoad=\"OnLoad\">" +
            "<ribbon><tabs>" +
            "<tab id=\"tabSkripsi\" label=\"Skripsi Palembang\">" +
            "<group id=\"grpPanel\" label=\"Skripsi Palembang\">" +
            "<button id=\"btnBukaPanel\" label=\"Buka Panel\" size=\"large\" onAction=\"BukaPanel\"" +
            " screentip=\"Buka panel Skripsi Palembang\"" +
            " supertip=\"Tulis sub-bab, sampul, daftar isi, dan daftar pustaka langsung di dokumen.\"/>" +
            "<button id=\"btnUjiSisip\" label=\"Uji Sisip\" size=\"normal\" onAction=\"UjiSisip\"" +
            " screentip=\"Sisip teks uji\"" +
            " supertip=\"Menyisipkan satu paragraf uji coba di posisi kursor.\"/>" +
            "</group>" +
            "</tab>" +
            "</tabs></ribbon></customUI>";

        public void OnConnection(object application, ext_ConnectMode ConnectMode, object AddInInst, ref Array Custom)
        {
            try
            {
                App = (Microsoft.Office.Interop.Word.Application)application;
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

        public void OnBeginShutdown(ref Array Custom)
        {
            TutupPanel();
        }

        void TutupPanel()
        {
            try
            {
                if (_panel != null && !_panel.IsDisposed)
                {
                    if (_panel.InvokeRequired) _panel.BeginInvoke(new MethodInvoker(delegate { _panel.Close(); }));
                    else _panel.Close();
                }
            }
            catch (Exception e) { Util.Log("TutupPanel: " + e.Message); }
        }

        // ---- IRibbonExtensibility ----
        public void GetCustomUI(string RibbonID, out string RibbonXml)
        {
            RibbonXml = RibbonXmlTeks;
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
                if (_panel == null || _panel.IsDisposed) _panel = new Panel();
                _panel.Tampilkan();
            }
            catch (Exception e) { Util.Log("BukaPanel: " + e.Message); }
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
