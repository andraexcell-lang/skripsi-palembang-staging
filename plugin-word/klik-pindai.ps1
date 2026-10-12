Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$proc = Get-Process -Name WINWORD | Select-Object -First 1
$wshell = New-Object -ComObject WScript.Shell
$wshell.AppActivate($proc.Id)
Start-Sleep -Milliseconds 400

# Di screenshot: Tombol "Pindai Dokumen" berada di tengah panel.
# Lebar panel sekitar 500px di sisi kanan (dari X=1420 ke 1920).
# Pusat horizontal panel adalah X ≈ 1670.
# Posisi tombol "Pindai Dokumen" secara vertikal berada di Y ≈ 565.
[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(1670, 565)
Start-Sleep -Milliseconds 150

$signature = @'
[DllImport("user32.dll",CharSet=CharSet.Auto, CallingConvention=CallingConvention.StdCall)]
public static extern void mouse_event(long dwFlags, long dx, long dy, long cButtons, long dwExtraInfo);
'@
if (-not ([System.Management.Automation.PSTypeName]'Win32Mouse8').Type) {
    Add-Type -MemberDefinition $signature -Name "Win32Mouse8" -Namespace "Win32"
}
[Win32.Win32Mouse8]::mouse_event(0x0002, 0, 0, 0, 0)
[Win32.Win32Mouse8]::mouse_event(0x0004, 0, 0, 0, 0)

Start-Sleep -Seconds 2
