Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$proc = Get-Process -Name WINWORD -ErrorAction SilentlyContinue | Select-Object -First 1
if ($proc) {
    $wshell = New-Object -ComObject WScript.Shell
    $wshell.AppActivate($proc.Id)
    Start-Sleep -Milliseconds 800
}

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($bmp)
$graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save('C:\Users\user\Documents\Proyek Bawaan\screenshot_word.png', [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bmp.Dispose()
Write-Host "Screenshot sukses disimpan ke C:\Users\user\Documents\Proyek Bawaan\screenshot_word.png"
