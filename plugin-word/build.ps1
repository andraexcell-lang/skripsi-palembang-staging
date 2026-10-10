# build.ps1 — kompilasi SkripsiPalembangAddin.dll (csc .NET Framework, tanpa Visual Studio)
# Pemakaian: powershell -ExecutionPolicy Bypass -File build.ps1
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$lib = Join-Path $root 'lib'
$build = Join-Path $root 'build'
New-Item -ItemType Directory -Force -Path $build | Out-Null

# WebView2 SDK: unduh dari NuGet bila belum ada
if (-not (Test-Path (Join-Path $lib 'Microsoft.Web.WebView2.Core.dll'))) {
    $nupkg = "$env:TEMP\microsoft.web.webview2.1.0.2903.40.nupkg"
    curl.exe -sSL --retry 2 -o $nupkg 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg'
    if ($LASTEXITCODE -ne 0) { throw 'Unduh WebView2 SDK gagal' }
    $zip = "$env:TEMP\webview2-sdk.zip"
    Copy-Item $nupkg $zip -Force
    $tmp = "$env:TEMP\webview2-sdk"
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
    Expand-Archive -Path $zip -DestinationPath $tmp -Force
    $libdir = @("$tmp\lib\net462", "$tmp\lib\netcoreapp3.0") | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $libdir) { throw 'Folder lib tidak ditemukan di paket WebView2' }
    Copy-Item "$libdir\Microsoft.Web.WebView2.Core.dll", "$libdir\Microsoft.Web.WebView2.WinForms.dll" $lib -Force
    Copy-Item "$tmp\runtimes\win-x64\native\WebView2Loader.dll" (Join-Path $lib 'WebView2Loader.x64.dll') -Force
    Copy-Item "$tmp\runtimes\win-x86\native\WebView2Loader.dll" (Join-Path $lib 'WebView2Loader.x86.dll') -Force
}

# PIA Word dari GAC
$gacWord = Get-ChildItem 'C:\Windows\assembly\GAC_MSIL\Microsoft.Office.Interop.Word' -Directory -ErrorAction Stop |
    Select-Object -First 1 -ExpandProperty FullName
$pia = Get-ChildItem $gacWord -Filter 'Microsoft.Office.Interop.Word.dll' -ErrorAction Stop |
    Select-Object -First 1 -ExpandProperty FullName

# PIA Extensibility (IDTExtensibility2) & OFFICE.DLL (IRibbonExtensibility) —
# di-EMBED via /link sehingga assembly kita tidak butuh PIA ini di target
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

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$srcs = (Get-ChildItem (Join-Path $root 'src\*.cs')).FullName
$out = Join-Path $build 'SkripsiPalembangAddin.dll'

& $csc /nologo /target:library /optimize+ /platform:anycpu `
    "/out:$out" "/r:$pia" "/link:$ext" "/link:$office" /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll `
    "/r:$lib\Microsoft.Web.WebView2.Core.dll" "/r:$lib\Microsoft.Web.WebView2.WinForms.dll" $srcs
if ($LASTEXITCODE -ne 0) { throw 'Kompilasi gagal' }

Copy-Item (Join-Path $lib '*.dll') $build -Force
Write-Output ("OK: " + $out)
