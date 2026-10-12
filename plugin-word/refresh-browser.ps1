Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$proc = Get-Process -Name chrome | Where-Object { $_.MainWindowTitle -match 'Skripsi Palembang' } | Select-Object -First 1
if (-not $proc) {
    $proc = Get-Process -Name msedge | Where-Object { $_.MainWindowTitle -match 'Skripsi Palembang' } | Select-Object -First 1
}

if ($proc) {
    $wshell = New-Object -ComObject WScript.Shell
    $wshell.AppActivate($proc.Id)
    Start-Sleep -Milliseconds 500
    
    # Tekan Ctrl+F5 untuk hard refresh halaman web
    [System.Windows.Forms.SendKeys]::SendWait("^{F5}")
    Start-Sleep -Seconds 3
    Write-Host "Halaman Web berhasil di-Hard Refresh (Ctrl+F5)."
} else {
    Write-Host "Browser Skripsi Palembang tidak ditemukan."
}
