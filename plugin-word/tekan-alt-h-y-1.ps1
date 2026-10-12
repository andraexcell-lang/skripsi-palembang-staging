Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$proc = Get-Process -Name WINWORD | Select-Object -First 1
$wshell = New-Object -ComObject WScript.Shell
$wshell.AppActivate($proc.Id)
Start-Sleep -Milliseconds 400

# Bersihkan teks "Y1" dulu
[System.Windows.Forms.SendKeys]::SendWait("^a{BACKSPACE}")
Start-Sleep -Milliseconds 300

# Tekan Alt, lalu lepaskan, lalu H, lalu Y, lalu 1 secara terpisah
[System.Windows.Forms.SendKeys]::SendWait("%")
Start-Sleep -Milliseconds 400
[System.Windows.Forms.SendKeys]::SendWait("H")
Start-Sleep -Milliseconds 400
[System.Windows.Forms.SendKeys]::SendWait("Y")
Start-Sleep -Milliseconds 400
[System.Windows.Forms.SendKeys]::SendWait("1")
Start-Sleep -Seconds 3

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($bmp)
$graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save('C:\Users\user\Documents\Proyek Bawaan\screenshot_panel_terbuka_2.png', [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bmp.Dispose()
Write-Host "Screenshot Panel Terbuka 2 disimpan"
