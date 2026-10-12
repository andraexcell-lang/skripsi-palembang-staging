param([string]$DocPath, [string]$PdfPath)
$word = [System.Runtime.InteropServices.Marshal]::GetActiveObject('Word.Application')
$doc = $word.ActiveDocument
$wdFormatPDF = 17
$doc.SaveAs([ref]$PdfPath, [ref]$wdFormatPDF)
Write-Host "PDF tersimpan di: $PdfPath"
