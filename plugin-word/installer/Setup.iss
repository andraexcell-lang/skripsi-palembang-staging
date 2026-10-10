; Setup.iss — installer plugin Word Skripsi Palembang
; COM add-in .NET Framework (AnyCPU) + panel WebView2, registrasi PER-USER (HKCU,
; tanpa admin) — format sama dengan plugin kompetitor, 100% kode kita sendiri.
;
; Build:  powershell -File ..\build-installer.ps1  (menjalankan build.ps1 lalu ISCC)

#define Nama "Skripsi Palembang untuk Word"
#define Versi "1.0.0"
#define GuidAddin "{6F9B2E7A-1C4D-4A85-9E3F-7B2D8C5A0146}"
#define ProgId "SkripsiPalembang.WordAddin"
#define Kelas "SkripsiPalembang.Addin.Koneksi"
; Kelas COM PanelKontrol — dibuat Office lewat ICTPFactory.CreateCTP(ProgId)
; untuk menempatkan panel sebagai task pane DI DALAM jendela Word
#define GuidPanel "{7E5C1A94-2B6D-4F3E-8A19-C0D47B2E6F51}"
#define ProgIdPanel "SkripsiPalembang.Addin.PanelKontrol"

[Setup]
AppId={{A3D7C9E4-5B21-4F86-8C30-9E7A12B6D4F5}
AppName={#Nama}
AppVersion={#Versi}
AppPublisher=Skripsi Palembang
DefaultDirName={localappdata}\SkripsiPalembang
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\build
OutputBaseFilename=SkripsiPalembangSetup-{#Versi}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\SkripsiPalembangAddin.dll

[Files]
Source: "..\build\SkripsiPalembangAddin.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\build\Microsoft.Web.WebView2.Core.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\build\Microsoft.Web.WebView2.WinForms.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\build\WebView2Loader.x64.dll"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\build\WebView2Loader.x86.dll"; DestDir: "{app}"; Flags: ignoreversion

[UninstallDelete]
Type: filesandordirs; Name: "{localappdata}\SkripsiPalembang"

[Code]
{ Registrasi gaya regasm (managed COM), tetap di HKCU — setara HKCR per-user.
  Word membaca HKCU\Software\Microsoft\Office\Word\Addins\<ProgId>,
  memecahkan ProgId -> CLSID, lalu memuat lewat shim mscoree. }

procedure Daftarkan();
var
  dll, kelas, codebase: string;
begin
  dll := ExpandConstant('{app}\SkripsiPalembangAddin.dll');
  kelas := '{#GuidAddin}';
  codebase := 'file:///' + dll;
  StringChangeEx(codebase, '\', '/', True);
  StringChangeEx(codebase, ' ', '%20', True);

  // Bersihkan sisa kunci salah tulis dari build awal: tanpa kurung kurawal,
  // tertulis di pandangan 32-bit (WOW64) sehingga tak terbaca Word x64.
  RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Classes\WOW6432Node\CLSID\6F9B2E7A-1C4D-4A85-9E3F-7B2D8C5A0146');
  RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Classes\CLSID\6F9B2E7A-1C4D-4A85-9E3F-7B2D8C5A0146');

  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas, '', '{#Kelas}');
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas + '\InprocServer32', '', 'mscoree.dll');
  // Assembly = fusion display name (regasm-style), BUKAN path file —
  // path membuat mscoree gagal resolve (0x80040154 REGDB_E_CLASSNOTREG).
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas + '\InprocServer32', 'Assembly',
    'SkripsiPalembangAddin, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null');
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas + '\InprocServer32', 'Class', '{#Kelas}');
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas + '\InprocServer32', 'CodeBase', codebase);
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas + '\InprocServer32', 'RuntimeVersion', 'v4.0.30319');
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas + '\InprocServer32', 'ThreadingModel', 'Both');

  RegWriteStringValue(HKCU, 'Software\Classes\{#ProgId}\CLSID', '', kelas);

  // PanelKontrol — kelas COM task pane (pola persis kompetitor): Office
  // CoCreateInstance kelas ini lalu menempatkannya di task pane Word.
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\{#GuidPanel}', '', '{#ProgIdPanel}');
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\{#GuidPanel}\InprocServer32', '', 'mscoree.dll');
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\{#GuidPanel}\InprocServer32', 'Assembly',
    'SkripsiPalembangAddin, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null');
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\{#GuidPanel}\InprocServer32', 'Class', '{#ProgIdPanel}');
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\{#GuidPanel}\InprocServer32', 'CodeBase', codebase);
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\{#GuidPanel}\InprocServer32', 'RuntimeVersion', 'v4.0.30319');
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\{#GuidPanel}\InprocServer32', 'ThreadingModel', 'Both');
  RegWriteStringValue(HKCU, 'Software\Classes\{#ProgIdPanel}\CLSID', '', '{#GuidPanel}');

  RegWriteStringValue(HKCU, 'Software\Microsoft\Office\Word\Addins\{#ProgId}', 'Description',
    'Panel Skripsi Palembang di dalam Microsoft Word');
  RegWriteStringValue(HKCU, 'Software\Microsoft\Office\Word\Addins\{#ProgId}', 'FriendlyName', 'Skripsi Palembang');
  // LoadBehavior WAJIB 3 (load at startup + on demand). Word LTSC 2021
  // diam-diam melewati add-in dengan nilai 1 (teruji: 1 = tak pernah
  // termuat, 3 = termuat otomatis; kompetitor Mantra juga memakai 3).
  RegWriteDWordValue(HKCU, 'Software\Microsoft\Office\Word\Addins\{#ProgId}', 'LoadBehavior', 3);
end;

procedure HapusRegistrasi();
begin
  RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Classes\CLSID\{#GuidAddin}');
  RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Classes\CLSID\{#GuidPanel}');
  RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Classes\{#ProgIdPanel}');
  RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Classes\WOW6432Node\CLSID\6F9B2E7A-1C4D-4A85-9E3F-7B2D8C5A0146');
  RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Classes\CLSID\6F9B2E7A-1C4D-4A85-9E3F-7B2D8C5A0146');
  RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Classes\{#ProgId}');
  RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Microsoft\Office\Word\Addins\{#ProgId}');
end;

function AdaWebView2: Boolean;
var
  pv: string;
begin
  Result :=
    RegQueryStringValue(HKLM, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', pv) or
    RegQueryStringValue(HKLM, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', pv) or
    RegQueryStringValue(HKCU, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', pv);
  if Result then
    Result := pv <> '';
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
  begin
    Daftarkan();
    if not AdaWebView2 then
      MsgBox('WebView2 Runtime belum terdeteksi. Pasang dulu agar panel bisa tampil:'#13#10 +
        'https://go.microsoft.com/fwlink/p/?LinkId=2124703', mbInformation, MB_OK);
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usUninstall then
    HapusRegistrasi();
end;
