Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$proc = Get-Process -Name WINWORD | Select-Object -First 1
$wshell = New-Object -ComObject WScript.Shell
$wshell.AppActivate($proc.Id)
Start-Sleep -Milliseconds 400

# Di screenshot: Tombol "Judul bab" (Bab I Pendahuluan) berada di X ≈ 865% lebar layar = 1860, Y ≈ 658
# Koordinat teks "Judul bab": X ≈ 865 atau 870?
# Lebar jendela taskpane: dari X ≈ 1410 sampai 1900.
# "Judul bab" berada di sebelah kanan "Bab I Pendahuluan", kira-kira X ≈ 865 di panel, yaitu X ≈ 865? 
# Tunggu, mari hitung: Panel dari X=1410 ke X=1910 (lebar 500 px).
# "Judul bab" ada di sekitar X=1865, Y=658.
[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(1865, 658)
Start-Sleep -Milliseconds 150

$signature = @'
[DllImport("user32.dll",CharSet=CharSet.Auto, CallingConvention=CallingConvention.StdCall)]
public static extern void mouse_event(long dwFlags, long dx, long dy, long cButtons, long dwExtraInfo);
'@
if (-not ([System.Management.Automation.PSTypeName]'Win32Mouse5').Type) {
    Add-Type -MemberDefinition $signature -Name "Win32Mouse5" -Namespace "Win32"
}
[Win32.Win32Mouse5]::mouse_event(0x0002, 0, 0, 0, 0)
[Win32.Win32Mouse5]::mouse_event(0x0004, 0, 0, 0, 0)

Start-Sleep -Seconds 2

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($bmp)
$graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save('C:\Users\user\Documents\Proyek Bawaan\screenshot_judul_bab_masuk.png', [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bmp.Dispose()
Write-Host "Screenshot Judul Bab Masuk disimpan"
