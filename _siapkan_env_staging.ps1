# ============================================================================
#  _siapkan_env_staging.ps1
#  Menyiapkan berkas env untuk Skripsi-Palembang-Staging TANPA menampilkan
#  nilai rahasia ke layar.
#
#  1. backend/.env            <- disalin dari backend/.env.staging bila belum ada
#  2. GEMINI_API_KEY          <- dari env sistem, atau "E:\PROYEK AUTOTESIS\API KEY GEM.txt"
#  3. frontend/.env.local     <- NEXT_PUBLIC_API_URL + Supabase (dari backend/.env)
# ============================================================================
param(
    [Parameter(Mandatory = $true)][string]$Root
)

$ErrorActionPreference = 'Stop'
# %~dp0 di .bat berakhiran '\' dan bisa terbawa sebagai kutip -> bersihkan dulu.
$Root     = $Root.Trim().Trim('"').TrimEnd([char]92)
$root     = (Resolve-Path -LiteralPath $Root).Path
$backend  = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'

function Baca-Env([string]$path) {
    $map = @{}
    if (Test-Path -LiteralPath $path) {
        foreach ($baris in Get-Content -LiteralPath $path) {
            $t = $baris.Trim()
            if (-not $t -or $t.StartsWith('#')) { continue }
            $i = $t.IndexOf('=')
            if ($i -lt 1) { continue }
            $map[$t.Substring(0, $i).Trim()] = $t.Substring($i + 1).Trim()
        }
    }
    return $map
}

function Tambah-Baris([string]$path, [string]$baris) {
    $teks = ''
    if (Test-Path -LiteralPath $path) {
        $teks = [System.IO.File]::ReadAllText($path)
    }
    if ($teks.Length -gt 0 -and -not $teks.EndsWith("`n")) { $teks += "`r`n" }
    $teks += $baris + "`r`n"
    [System.IO.File]::WriteAllText($path, $teks, (New-Object System.Text.UTF8Encoding($false)))
}

function Tulis-Baris([string]$path, [string[]]$baris) {
    $teks = ($baris -join "`r`n") + "`r`n"
    [System.IO.File]::WriteAllText($path, $teks, (New-Object System.Text.UTF8Encoding($false)))
}

# ---------------------------------------------------------------- 1. backend/.env
$envPath     = Join-Path $backend '.env'
$stagingPath = Join-Path $backend '.env.staging'

if (-not (Test-Path -LiteralPath $envPath)) {
    if (Test-Path -LiteralPath $stagingPath) {
        Copy-Item -LiteralPath $stagingPath -Destination $envPath
        Write-Host '[OK] backend\.env dibuat dari .env.staging'
    } else {
        New-Item -ItemType File -Path $envPath | Out-Null
        Write-Host '[!]  backend\.env dibuat kosong (.env.staging tidak ditemukan)'
    }
} else {
    Write-Host '[..] backend\.env sudah ada'
}

$envMap = Baca-Env $envPath

# ------------------------------------------------------- 2. GEMINI_API_KEY
$kunci  = $envMap['GEMINI_API_KEY']
$sumber = $null

if ([string]::IsNullOrWhiteSpace($kunci)) {
    if (-not [string]::IsNullOrWhiteSpace($env:GEMINI_API_KEY)) {
        $kunci  = $env:GEMINI_API_KEY
        $sumber = 'variabel lingkungan GEMINI_API_KEY'
    }
    if (-not $kunci) {
        foreach ($file in @('E:\PROYEK AUTOTESIS\API KEY GEM.txt')) {
            if (Test-Path -LiteralPath $file) {
                $isi = Baca-Env $file
                if (-not [string]::IsNullOrWhiteSpace($isi['GEMINI_API_KEY'])) {
                    $kunci  = $isi['GEMINI_API_KEY']
                    $sumber = $file
                    break
                }
            }
        }
    }
    if ($kunci) {
        Tambah-Baris $envPath ('GEMINI_API_KEY=' + $kunci)
        Write-Host ('[OK] GEMINI_API_KEY diisi dari ' + $sumber)
    } else {
        Tambah-Baris $envPath 'GEMINI_API_KEY=ISI_DI_SINI'
        Write-Host '[!]  GEMINI_API_KEY belum tersedia.'
        Write-Host '     Server tetap bisa jalan, tetapi fitur generate AI akan gagal.'
        Write-Host '     Isi manual di backend\.env -> GEMINI_API_KEY=...'
    }
} else {
    Write-Host '[..] GEMINI_API_KEY sudah ada di backend\.env'
}

# ------------------------------------------------------- 3. frontend/.env.local
$localPath = Join-Path $frontend '.env.local'

if (Test-Path -LiteralPath $localPath) {
    Write-Host '[..] frontend\.env.local sudah ada'
} else {
    $envMap   = Baca-Env $envPath
    $supaUrl  = $envMap['SUPABASE_URL']
    $supaAnon = $envMap['SUPABASE_ANON_KEY']

    $baris = @(
        '# Dibuat otomatis oleh MULAI_SKRIPSI_PALEMBANG.bat',
        '# Backend lokal berjalan di port 5000.',
        'NEXT_PUBLIC_API_URL=http://localhost:5000'
    )
    if ($supaUrl -and $supaAnon) {
        $baris += ('NEXT_PUBLIC_SUPABASE_URL=' + $supaUrl)
        $baris += ('NEXT_PUBLIC_SUPABASE_ANON_KEY=' + $supaAnon)
        Tulis-Baris $localPath $baris
        Write-Host '[OK] frontend\.env.local dibuat (API 5000 + Supabase staging)'
    } else {
        Tulis-Baris $localPath $baris
        Write-Host '[!]  frontend\.env.local dibuat TANPA Supabase (kunci tidak ditemukan).'
    }
}

Write-Host '[OK] Penyiapan env selesai.'
exit 0
