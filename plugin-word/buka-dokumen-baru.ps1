$ErrorActionPreference = 'Stop'
$word = [System.Runtime.InteropServices.Marshal]::GetActiveObject('Word.Application')
$word.Visible = $true
$word.Activate()
$doc = $word.Documents.Add()
$doc.Activate()

$wshell = New-Object -ComObject WScript.Shell
$proc = Get-Process -Name WINWORD | Select-Object -First 1
$wshell.AppActivate($proc.Id)
Start-Sleep -Milliseconds 500

Write-Host "Word Dokumen Baru siap untuk pengujian taskpane."
