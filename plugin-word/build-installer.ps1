# build-installer.ps1 — kompilasi add-in lalu rakit installer Inno Setup
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

& (Join-Path $root 'build.ps1')

$iscc = 'C:\Program Files (x86)\Inno Setup 6\ISCC.exe'
if (-not (Test-Path $iscc)) { throw 'ISCC.exe (Inno Setup 6) tidak ditemukan' }

& $iscc (Join-Path $root 'installer\Setup.iss')
if ($LASTEXITCODE -ne 0) { throw 'Kompilasi installer gagal' }

$exe = Join-Path $root 'build\SkripsiPalembangSetup-1.0.0.exe'
if (-not (Test-Path $exe)) { throw 'Hasil installer tidak ditemukan' }
Write-Output ('OK: ' + $exe)
