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

& $csc /nologo /target:exe /optimize+ /main:UjiKata.Program `
    "/out:$out" "/r:$pia" /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:Microsoft.CSharp.dll `
    "/r:$lib\Microsoft.Web.WebView2.Core.dll" "/r:$lib\Microsoft.Web.WebView2.WinForms.dll" $srcs $ujiSrc
if ($LASTEXITCODE -ne 0) { throw 'Kompilasi harness gagal' }

& $out
exit $LASTEXITCODE
