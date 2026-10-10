; Setup.iss — installer plugin Word Skripsi Palembang
; COM add-in .NET Framework (AnyCPU) + panel WebView2, registrasi PER-USER (HKCU,
; tanpa admin) — format sama dengan plugin kompetitor, 100% kode kita sendiri.
;
; Build:  powershell -File ..\build-installer.ps1  (menjalankan build.ps1 lalu ISCC)

#define Nama "Skripsi Palembang untuk Word"
#define Versi "1.0.0"
#define GuidAddin "6F9B2E7A-1C4D-4A85-9E3F-7B2D8C5A0146"
#define ProgId "SkripsiPalembang.WordAddin"
#define Kelas "SkripsiPalembang.Addin.Koneksi"

[Setup]
AppId={{A3D7C9E4-5B21-4F86-8C30-9E7A12B6D4F5}
AppName={#Nama}
AppVersion={#Versi}
AppPublisher=Skripsi Palembang
DefaultDirName={localappdata}\SkripsiPalembang
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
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

  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas, '', '{#Kelas}');
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas + '\InprocServer32', '', 'mscoree.dll');
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas + '\InprocServer32', 'Assembly', dll);
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas + '\InprocServer32', 'Class', '{#Kelas}');
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas + '\InprocServer32', 'CodeBase', codebase);
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas + '\InprocServer32', 'RuntimeVersion', 'v4.0.30319');
  RegWriteStringValue(HKCU, 'Software\Classes\CLSID\' + kelas + '\InprocServer32', 'ThreadingModel', 'Both');

  RegWriteStringValue(HKCU, 'Software\Classes\{#ProgId}\CLSID', '', kelas);

  RegWriteStringValue(HKCU, 'Software\Microsoft\Office\Word\Addins\{#ProgId}', 'Description',
    'Panel Skripsi Palembang di dalam Microsoft Word');
  RegWriteStringValue(HKCU, 'Software\Microsoft\Office\Word\Addins\{#ProgId}', 'FriendlyName', 'Skripsi Palembang');
  RegWriteDWordValue(HKCU, 'Software\Microsoft\Office\Word\Addins\{#ProgId}', 'LoadBehavior', 1);
end;

procedure HapusRegistrasi();
begin
  RegDeleteKeyIncludingSubkeys(HKCU, 'Software\Classes\CLSID\{#GuidAddin}');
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
