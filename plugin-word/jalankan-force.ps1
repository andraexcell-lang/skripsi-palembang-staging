$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$src = 'C:\Users\user\Documents\Proyek Bawaan\Skripsi-Palembang-Staging\plugin-word\uji\TestLiveStreamForce.cs'
$out = 'C:\Users\user\Documents\Proyek Bawaan\Skripsi-Palembang-Staging\plugin-word\build\TestLiveStreamForce.exe'
& $csc /nologo /target:exe /out:$out $src
if ($LASTEXITCODE -eq 0) {
    & $out
}
