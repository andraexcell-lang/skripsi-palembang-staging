# plugin-word — plugin desktop Word Skripsi Palembang

Installer `.exe` (Inno Setup) + COM add-in .NET Framework + panel WebView2.
Format dan arsitektur meniru plugin kompetitor (mantrariset.com) — registrasi
per-user tanpa admin, tab ribbon di Word, panel web yang bicara ke Word lewat
jembatan JSON — tetapi **100% kode sendiri**, tanpa satu pun baris dari produk
mereka.

## Struktur

```
plugin-word/
  src/
    Addin.cs      IDTExtensibility2 + IRibbonExtensibility (IID Office standar,
                  dideklarasikan manual — tanpa Visual Studio/VSTO) + ribbon XML
    Panel.cs      Form WinForms berisi WebView2 -> frontend/public/word/panel.html
    Jembatan.cs   Protokol JSON {id, cmd, data} <-> {id, ok, data|error}:
                  ping, baca, sisip, sisipSub, gantiDapus, nomorHalaman,
                  bacaSeleksi, gantiSeleksi. Engine Selection
                  (TypeText/TypeParagraph + format per paragraf).
    Util.cs       Log, Norm, CocokJudul (port cocokJudul taskpane.js)
  uji/UjiKata.cs  Harness: menjalankan semua perintah ke Word tak-terlihat
  installer/Setup.iss  Inno Setup: registrasi HKCU CLSID/mscoree + Addins
  build.ps1       Kompilasi dengan csc .NET Framework (otomatis unduh WebView2 SDK)
  uji.ps1         Kompilasi + jalankan harness (butuh Word terpasang)
  build-installer.ps1  build.ps1 + ISCC -> build/SkripsiPalembangSetup-1.0.0.exe
```

## Prasyarat

- Windows + Microsoft Office Word (PIA `Microsoft.Office.Interop.Word` 15 di GAC)
- .NET Framework 4.x (csc v4.0.30319 bawaan Windows)
- Inno Setup 6 (`ISCC.exe`) untuk installer
- WebView2 Runtime (umum di Windows 10/11; installer memberi peringatan bila tak ada)

## Perintah

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1           # -> build\SkripsiPalembangAddin.dll
powershell -ExecutionPolicy Bypass -File uji.ps1             # harness uji Word (27 asersi)
powershell -ExecutionPolicy Bypass -File build-installer.ps1 # -> build\SkripsiPalembangSetup-1.0.0.exe
```

## Catatan desain

- `Range.InsertXML` menolak XML buatan kita ("Markup XML tidak dapat disisipkan")
  meski sudah divalidasi skema — satu-satunya XML yang diterima adalah
  WordOpenXML milik Word sendiri (diuji menyeluruh). Karena itu seluruh sisip
  memakai engine Selection interop, sudah ditest 27/27 lulus.
- Panel di-host: `https://skripsi-palembang-saas.vercel.app/word/panel.html` (frontend produksi; API default = backend produksi)
  (konstanta `Panel.Url`). API default panel = backend staging Railway.
- `WebView2Loader.x64/x88` disalin sesuai arsitektur proses Word saat panel
  dibuka, lalu di-`LoadLibrary` agar DllImport Core.dll menemukannya.
- Log native: `%LOCALAPPDATA%\SkripsiPalembang\addin.log`.
