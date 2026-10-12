$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$pia = (Get-ChildItem 'C:\Windows\assembly\GAC_MSIL\Microsoft.Office.Interop.Word' -Recurse -Filter 'Microsoft.Office.Interop.Word.dll' | Select-Object -First 1).FullName
$src = 'C:\Users\user\Documents\Proyek Bawaan\Skripsi-Palembang-Staging\plugin-word\uji\CekParagraf.cs'
$out = 'C:\Users\user\Documents\Proyek Bawaan\Skripsi-Palembang-Staging\plugin-word\build\CekParagraf.exe'
& $csc /nologo /target:exe /out:$out /r:$pia $src
if ($LASTEXITCODE -eq 0) {
    & $out
}
