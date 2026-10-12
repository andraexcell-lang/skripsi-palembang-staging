Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$word = [System.Runtime.InteropServices.Marshal]::GetActiveObject('Word.Application')
$word.Visible = $true
$word.Activate()
$doc = $word.ActiveDocument

# Ubah tampilan zoom ke 75% atau Page Fit agar seluruh halaman 1 dan 2 terlihat penuh berdampingan
$word.ActiveWindow.View.Zoom.PageColumns = 2
$word.ActiveWindow.View.Zoom.Percentage = 70
$word.Selection.HomeKey(6) # Balik ke paling awal

$proc = Get-Process -Name WINWORD | Select-Object -First 1
$wshell = New-Object -ComObject WScript.Shell
$wshell.AppActivate($proc.Id)
Start-Sleep -Milliseconds 600

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($bmp)
$graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save('C:\Users\user\Documents\Proyek Bawaan\screenshot_word_two_pages.png', [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bmp.Dispose()
Write-Host "Screenshot Two Pages disimpan"
