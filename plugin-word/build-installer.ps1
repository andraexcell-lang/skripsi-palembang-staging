# build-installer.ps1 — kompilasi add-in lalu rakit installer Inno Setup
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

& (Join-Path $root 'build.ps1')

$iscc = 'C:\Program Files (x86)\Inno Setup 6\ISCC.exe'
if (-not (Test-Path $iscc)) { throw 'ISCC.exe (Inno Setup 6) tidak ditemukan' }

& $iscc (Join-Path $root 'installer\Setup.iss')
if ($LASTEXITCODE -ne 0) { throw 'Kompilasi installer gagal' }

# Versi diambil dari Setup.iss (#define Versi) agar tak ada hardcode yang ketinggalan.
$iss = Get-Content (Join-Path $root 'installer\Setup.iss') -Raw
if ($iss -notmatch '#define Versi\s+"([^"]+)"') { throw 'Versi tidak ditemukan di Setup.iss' }
$v = $Matches[1]
$exe = Join-Path $root ('build\SkripsiPalembangSetup-' + $v + '.exe')
if (-not (Test-Path $exe)) { throw 'Hasil installer tidak ditemukan' }
Write-Output ('OK: ' + $exe)
