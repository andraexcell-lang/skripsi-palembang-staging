Add-Type -AssemblyName System.Windows.Forms

$word = [System.Runtime.InteropServices.Marshal]::GetActiveObject('Word.Application')
$word.Visible = $true
$word.Activate()
# Kembalikan zoom normal 100% dan Page Fit
$word.ActiveWindow.View.Zoom.PageColumns = 1
$word.ActiveWindow.View.Zoom.Percentage = 100

# Cari dan klik tombol "Buka Panel" di CommandBars
try {
    # Di Word VSTO/COM, addin tombol ribbon atau command bar
    # Kita bisa eksekusi kontrol ribbon via SendKeys atau Aksesibilitas
} catch {}

# Klik tombol Buka Panel melalui koordinat layar
# Dari screenshot, ribbon kanan: "Buka Panel" berada di X ≈ 840, Y ≈ 155
[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(840, 155)
Start-Sleep -Milliseconds 200

# Lakukan klik kiri mouse
$signature = @'
[DllImport("user32.dll",CharSet=CharSet.Auto, CallingConvention=CallingConvention.StdCall)]
public static extern void mouse_event(long dwFlags, long dx, long dy, long cButtons, long dwExtraInfo);
'@
$mouse = Add-Type -MemberDefinition $signature -Name "Win32Mouse" -Namespace "Win32" -PassThru
$mouse::mouse_event(0x0002, 0, 0, 0, 0) # LEFTDOWN
$mouse::mouse_event(0x0004, 0, 0, 0, 0) # LEFTUP

Start-Sleep -Seconds 2
Write-Host "Klik Buka Panel berhasil dijalankan"
