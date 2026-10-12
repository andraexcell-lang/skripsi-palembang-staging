Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$proc = Get-Process -Name WINWORD | Select-Object -First 1
$wshell = New-Object -ComObject WScript.Shell
$wshell.AppActivate($proc.Id)
Start-Sleep -Milliseconds 300

# Ikon "Buka Panel" di layar 1920x1080 berada di grup Skripsi Palembang:
# Posisi horizontal: sekitar 88% lebar layar = 1920 * 0.84 = 1615? Tidak, coba cek:
# Lebar layar 1920. "Add-in" ada di sekitar 1520. "Buka Panel" ada di sekitar 1615, 1620.
# Ketinggian Ribbon ikon: Y=130 s/d 145.
# Mari kita coba klik di (1615, 140) dan juga (1620, 150)
[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(1615, 140)
Start-Sleep -Milliseconds 150

$signature = @'
[DllImport("user32.dll",CharSet=CharSet.Auto, CallingConvention=CallingConvention.StdCall)]
public static extern void mouse_event(long dwFlags, long dx, long dy, long cButtons, long dwExtraInfo);
'@
if (-not ([System.Management.Automation.PSTypeName]'Win32Mouse3').Type) {
    Add-Type -MemberDefinition $signature -Name "Win32Mouse3" -Namespace "Win32"
}
[Win32.Win32Mouse3]::mouse_event(0x0002, 0, 0, 0, 0)
[Win32.Win32Mouse3]::mouse_event(0x0004, 0, 0, 0, 0)

Start-Sleep -Seconds 3
