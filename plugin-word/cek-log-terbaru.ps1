$log = Join-Path $env:LOCALAPPDATA 'SkripsiPalembang\addin.log'
if (Test-Path $log) {
    Get-Content $log -Tail 30
}
