$log = Join-Path $env:LOCALAPPDATA 'SkripsiPalembang\addin.log'
if (Test-Path $log) {
    Get-Content $log -Tail 30
} else {
    Write-Host "Log tidak ada di $log"
}
