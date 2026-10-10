# uji.ps1 — kompilasi & jalankan harness uji logika add-in terhadap Word sungguhan
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$lib = Join-Path $root 'lib'
$build = Join-Path $root 'build'
$gacWord = Get-ChildItem 'C:\Windows\assembly\GAC_MSIL\Microsoft.Office.Interop.Word' -Directory | Select-Object -First 1 -ExpandProperty FullName
$pia = (Get-ChildItem $gacWord -Filter 'Microsoft.Office.Interop.Word.dll' | Select-Object -First 1).FullName
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$srcs = (Get-ChildItem (Join-Path $root 'src\*.cs')).FullName
$ujiSrc = Join-Path $root 'uji\UjiKata.cs'
$out = Join-Path $build 'UjiKata.exe'

# PIA Extensibility & OFFICE.DLL — di-embed (sama seperti build.ps1)
$ext = $null
$gacExt = 'C:\Windows\assembly\GAC\Extensibility'
if (Test-Path $gacExt) {
    $d = Get-ChildItem $gacExt -Directory | Select-Object -First 1
    if ($d) { $f = Get-ChildItem $d.FullName -Filter 'extensibility.dll' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($f) { $ext = $f.FullName } }
}
if (-not $ext) {
    $alt = 'C:\Program Files (x86)\Common Files\Microsoft Shared\MSEnv\PublicAssemblies\extensibility.dll'
    if (Test-Path $alt) { $ext = $alt } else { throw 'extensibility.dll (PIA) tidak ditemukan' }
}
$office = $null
$gacOffice = 'C:\Windows\assembly\GAC_MSIL\office'
if (Test-Path $gacOffice) {
    $d = Get-ChildItem $gacOffice -Directory | Select-Object -First 1
    if ($d) { $f = Get-ChildItem $d.FullName -Filter 'OFFICE.DLL' -ErrorAction SilentlyContinue | Select-Object -First 1; if ($f) { $office = $f.FullName } }
}
if (-not $office) { throw 'OFFICE.DLL (PIA) tidak ditemukan' }

& $csc /nologo /target:exe /optimize+ /main:UjiKata.Program `
    "/out:$out" "/r:$pia" "/link:$ext" "/link:$office" /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:Microsoft.CSharp.dll `
    "/r:$lib\Microsoft.Web.WebView2.Core.dll" "/r:$lib\Microsoft.Web.WebView2.WinForms.dll" $srcs $ujiSrc
if ($LASTEXITCODE -ne 0) { throw 'Kompilasi harness gagal' }

& $out
exit $LASTEXITCODE
