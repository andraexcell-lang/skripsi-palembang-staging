Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$proc = Get-Process -Name WINWORD | Select-Object -First 1
$wshell = New-Object -ComObject WScript.Shell
$wshell.AppActivate($proc.Id)
Start-Sleep -Milliseconds 400

# Di screenshot: Tombol biru "Generate" untuk 1.2 Identifikasi Masalah
# Berada di X ≈ 945% = 1815, Y ≈ 722 (di sebelah kanan "1.2 Identifikasi Masalah")
# Mari klik di X=1815, Y=722!
[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(1815, 722)
Start-Sleep -Milliseconds 150

$signature = @'
[DllImport("user32.dll",CharSet=CharSet.Auto, CallingConvention=CallingConvention.StdCall)]
public static extern void mouse_event(long dwFlags, long dx, long dy, long cButtons, long dwExtraInfo);
'@
if (-not ([System.Management.Automation.PSTypeName]'Win32Mouse7').Type) {
    Add-Type -MemberDefinition $signature -Name "Win32Mouse7" -Namespace "Win32"
}
[Win32.Win32Mouse7]::mouse_event(0x0002, 0, 0, 0, 0)
[Win32.Win32Mouse7]::mouse_event(0x0004, 0, 0, 0, 0)

Start-Sleep -Seconds 6

$bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height
$graphics = [System.Drawing.Graphics]::FromImage($bmp)
$graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
$bmp.Save('C:\Users\user\Documents\Proyek Bawaan\screenshot_generate_klik.png', [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bmp.Dispose()
Write-Host "Screenshot Generate Klik disimpan"
