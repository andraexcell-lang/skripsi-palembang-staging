Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$proc = Get-Process -Name WINWORD | Select-Object -First 1
$wshell = New-Object -ComObject WScript.Shell
$wshell.AppActivate($proc.Id)
Start-Sleep -Milliseconds 400

# Di screenshot: Tombol Uji Sisip berada di Ribbon sebelah kanan Buka Panel & Atur Halaman
# Keytip-nya tadi adalah "Y3"
[System.Windows.Forms.SendKeys]::SendWait("%")
Start-Sleep -Milliseconds 300
[System.Windows.Forms.SendKeys]::SendWait("H")
Start-Sleep -Milliseconds 300
[System.Windows.Forms.SendKeys]::SendWait("Y")
Start-Sleep -Milliseconds 300
[System.Windows.Forms.SendKeys]::SendWait("3")
Start-Sleep -Seconds 2

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($bmp)
$graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save('C:\Users\user\Documents\Proyek Bawaan\screenshot_uji_sisip.png', [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bmp.Dispose()
Write-Host "Screenshot Uji Sisip disimpan"
