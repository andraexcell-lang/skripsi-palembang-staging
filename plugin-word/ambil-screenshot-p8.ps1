Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$word = [System.Runtime.InteropServices.Marshal]::GetActiveObject('Word.Application')
$word.Visible = $true
$word.Activate()
$doc = $word.ActiveDocument

# Pilih paragraf 8 (Daftar bernomor "1. Masih...")
$p8 = $doc.Paragraphs.Item(8)
$p8.Range.Select()

$proc = Get-Process -Name WINWORD | Select-Object -First 1
$wshell = New-Object -ComObject WScript.Shell
$wshell.AppActivate($proc.Id)
Start-Sleep -Milliseconds 600

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($bmp)
$graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save('C:\Users\user\Documents\Proyek Bawaan\screenshot_word_p8.png', [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bmp.Dispose()
Write-Host "Screenshot P8 disimpan"
