$p1 = Get-Content "app.js" -TotalCount 677
$new = Get-Content "new_ai_logic.js"
$p2 = Get-Content "app.js" | Select-Object -Skip 760
$total = $p1 + $new + $p2
$total | Set-Content "app.js" -Encoding UTF8
Write-Host "Update completed."
