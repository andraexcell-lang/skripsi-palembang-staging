Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$proc = Get-Process -Name WINWORD | Select-Object -First 1
$wshell = New-Object -ComObject WScript.Shell
$wshell.AppActivate($proc.Id)
Start-Sleep -Milliseconds 300

# Di screenshot lebar 1920x1080:
# Ribbon "Buka Panel" berada di group "Skripsi Palembang" (sebelah kanan "Add-in")
# X ~ 840, Y ~ 155 adalah posisi teksnya. Ikonnya di X ~ 840, Y ~ 140
# Resolusi screenshot: 1920x1080
# Koordinat ikon "Buka Panel" tepatnya di X=1615, Y=145 (karena di sisi kanan ribbon!)
# Mari kita periksa: Ribbon grup "Skripsi Palembang" berada di sebelah kanan ribbon.
# Di gambar 1920x1080: "Buka Panel" ada di sekitar X=1615, Y=150.
[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(1615, 145)
Start-Sleep -Milliseconds 200

$signature = @'
[DllImport("user32.dll",CharSet=CharSet.Auto, CallingConvention=CallingConvention.StdCall)]
public static extern void mouse_event(long dwFlags, long dx, long dy, long cButtons, long dwExtraInfo);
'@
$mouse = Add-Type -MemberDefinition $signature -Name "Win32Mouse2" -Namespace "Win32" -PassThru
$mouse::mouse_event(0x0002, 0, 0, 0, 0) # LEFTDOWN
$mouse::mouse_event(0x0004, 0, 0, 0, 0) # LEFTUP

Start-Sleep -Seconds 3
Write-Host "Klik Buka Panel di X=1615 Y=145 dieksekusi"
