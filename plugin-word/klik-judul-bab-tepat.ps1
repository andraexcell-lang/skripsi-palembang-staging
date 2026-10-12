Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$proc = Get-Process -Name WINWORD | Select-Object -First 1
$wshell = New-Object -ComObject WScript.Shell
$wshell.AppActivate($proc.Id)
Start-Sleep -Milliseconds 400

# Di screenshot: Tombol "Judul bab" berada di sebelah kanan "Bab I Pendahuluan":
# X ≈ 865 dari 1920? Tunggu! Teks "Judul bab" ada di X ≈ 860 di gambar?
# Mari ukur pixel tepat di gambar:
# Gambar lebar 1920.
# Header panel "Skripsi Palembang" di X ≈ 1425.
# "Bab I Pendahuluan" teksnya dari X ≈ 1435 ke X ≈ 1580.
# "Judul bab" ada di X ≈ 1600 sampai 1660, Y ≈ 658!
# Mari klik di X=1630, Y=658!
[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(1630, 658)
Start-Sleep -Milliseconds 150

$signature = @'
[DllImport("user32.dll",CharSet=CharSet.Auto, CallingConvention=CallingConvention.StdCall)]
public static extern void mouse_event(long dwFlags, long dx, long dy, long cButtons, long dwExtraInfo);
'@
if (-not ([System.Management.Automation.PSTypeName]'Win32Mouse6').Type) {
    Add-Type -MemberDefinition $signature -Name "Win32Mouse6" -Namespace "Win32"
}
[Win32.Win32Mouse6]::mouse_event(0x0002, 0, 0, 0, 0)
[Win32.Win32Mouse6]::mouse_event(0x0004, 0, 0, 0, 0)

Start-Sleep -Seconds 2

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($bmp)
$graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save('C:\Users\user\Documents\Proyek Bawaan\screenshot_judul_bab_klik.png', [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bmp.Dispose()
Write-Host "Screenshot Judul Bab Klik disimpan"
