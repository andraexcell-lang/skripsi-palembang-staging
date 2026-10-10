using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace SkripsiPalembang.Addin
{
    // Konten panel: WebView2 yang memuat halaman panel.html milik kita (hosting Vercel).
    // Kelas ini TERDAFTAR sebagai COM (pola kompetitor): Office membuatnya lewat
    // ICTPFactory.CreateCTP(ProgId) lalu menempatkannya sebagai task pane DI DALAM
    // jendela Word. Bila pabrik CTP tak tersedia, PanelJendela membungkusnya.
    [ComVisible(true)]
    [Guid(PanelKontrol.ClassGuid)]
    [ClassInterface(ClassInterfaceType.AutoDual)]
    public class PanelKontrol : UserControl
    {
        public const string ClassGuid = "7E5C1A94-2B6D-4F3E-8A19-C0D47B2E6F51";
        public const string ProgIdCtp = "SkripsiPalembang.Addin.PanelKontrol";
        // Halaman panel versi desktop (di-hosting di frontend PRODUKSI)
        public const string Url = "https://skripsi-palembang-saas.vercel.app/word/panel.html";

        WebView2 _wv;
        Label _pesan;
        bool _mulai;

        [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern IntPtr LoadLibrary(string lpFileName);

        public PanelKontrol()
        {
            Dock = DockStyle.Fill;

            _wv = new WebView2();
            _wv.Dock = DockStyle.Fill;
            Controls.Add(_wv);

            _pesan = new Label();
            _pesan.Dock = DockStyle.Fill;
            _pesan.TextAlign = System.Drawing.ContentAlignment.MiddleCenter;
            _pesan.Padding = new Padding(16);
            _pesan.Visible = false;
            Controls.Add(_pesan);

            HandleCreated += async delegate { await Mulai(); };
        }

        async System.Threading.Tasks.Task Mulai()
        {
            if (_mulai) return;
            _mulai = true;
            try
            {
                SiapkanLoader();
                string userData = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "SkripsiPalembang", "WebView2");
                CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, userData, null);
                await _wv.EnsureCoreWebView2Async(env);

                _wv.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
                _wv.CoreWebView2.Settings.IsStatusBarEnabled = false;
                _wv.CoreWebView2.WebMessageReceived += Jembatan.Diterima;
                // Tautan verifikasi pair dibuka di browser sistem
                _wv.CoreWebView2.NewWindowRequested += delegate (object s, CoreWebView2NewWindowRequestedEventArgs e)
                {
                    e.Handled = true;
                    try
                    {
                        System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(e.Uri) { UseShellExecute = true });
                    }
                    catch (Exception ex) { Util.Log("Buka browser: " + ex.Message); }
                };
                _wv.Source = new Uri(Url);
                Util.Log("Panel dibuka: " + Url);
            }
            catch (Exception e)
            {
                Util.Log("WebView2 gagal: " + e);
                _wv.Visible = false;
                _pesan.Visible = true;
                _pesan.Text = "Gagal memuat panel WebView2.\r\n\r\nPastikan WebView2 Runtime terpasang:\r\n"
                    + "https://go.microsoft.com/fwlink/p/?LinkId=2124703\r\n\r\nDetail: " + e.Message;
            }
        }

        // WebView2Loader.dll harus ber-arsitektur sama dengan proses Word (x64/x86).
        // Salin file yang benar lalu LoadLibrary agar DllImport di Core.dll menemukannya.
        static void SiapkanLoader()
        {
            try
            {
                string dir = Path.GetDirectoryName(typeof(PanelKontrol).Assembly.Location);
                string src = Path.Combine(dir, IntPtr.Size == 8 ? "WebView2Loader.x64.dll" : "WebView2Loader.x86.dll");
                string dst = Path.Combine(dir, "WebView2Loader.dll");
                if (File.Exists(src)) File.Copy(src, dst, true);
                if (File.Exists(dst)) LoadLibrary(dst);
            }
            catch (Exception e) { Util.Log("SiapkanLoader: " + e.Message); }
        }
    }

    // Fallback: panel sebagai jendela terpisah (bila VSTO CTP tidak tersedia).
    public class PanelJendela : Form
    {
        public PanelJendela()
        {
            Text = "Skripsi Palembang";
            Width = 480;
            Height = 760;
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new System.Drawing.Size(380, 480);

            Controls.Add(new PanelKontrol());
        }

        public void Tampilkan()
        {
            if (!Visible) Show();
            BringToFront();
            Activate();
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            // Tombol X menyembunyikan; panel ditutup permanen saat add-in dilepas
            if (e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                Hide();
                return;
            }
            base.OnFormClosing(e);
        }
    }
}
