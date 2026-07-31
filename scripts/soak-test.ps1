# Soak test for Phase 6 wedge verification.
# Hammers backend + storefront for N iterations, records any timeout/failure,
# and checks that the backend log file keeps advancing (proves stdout is not blocked).
param(
    [int]$Iterations = 30,
    [int]$PauseMs = 2500
)

$ErrorActionPreference = 'Continue'
$pk = (Get-Content "C:\Users\opcha\.openclaw\workspace\promptshop\apps\storefront\.env" | Where-Object { $_ -match '^MEDUSA_PUBLISHABLE_KEY=(.+)' }) -replace '^MEDUSA_PUBLISHABLE_KEY=', ''
$pk = $pk.Trim()

$logFile = "C:\Users\opcha\.openclaw\workspace\promptshop\apps\backend\backend-dev.log"
$fails = @()
$times = @{ regions = @(); brand = @(); products = @(); storefront = @() }
$lastLogWrite = (Get-Item $logFile).LastWriteTime

for ($i = 1; $i -le $Iterations; $i++) {
    $r = curl.exe -s -o NUL --max-time 10 -H "x-publishable-api-key: $pk" -w "%{http_code} %{time_total}" "http://localhost:9000/store/regions" 2>$null
    if ($r -match '^200 ') { $times.regions += [double]($r -split ' ')[1] } else { $fails += "iter $i regions: $r" }

    $b = curl.exe -s -o NUL --max-time 10 -H "x-publishable-api-key: $pk" -w "%{http_code} %{time_total}" "http://localhost:9000/store/brand" 2>$null
    if ($b -match '^200 ') { $times.brand += [double]($b -split ' ')[1] } else { $fails += "iter $i brand: $b" }

    $p = curl.exe -s -o NUL --max-time 10 -H "x-publishable-api-key: $pk" -w "%{http_code} %{time_total}" "http://localhost:9000/store/products?fields=id,title,variants.prices.amount" 2>$null
    if ($p -match '^200 ') { $times.products += [double]($p -split ' ')[1] } else { $fails += "iter $i products: $p" }

    if ($i % 3 -eq 0) {
        $s = curl.exe -s -o NUL --max-time 10 -w "%{http_code} %{time_total}" "http://localhost:3000/" 2>$null
        if ($s -match '^200 ') { $times.storefront += [double]($s -split ' ')[1] } else { $fails += "iter $i storefront: $s" }
    }
    Start-Sleep -Milliseconds $PauseMs
}

$now = (Get-Item $logFile).LastWriteTime
Write-Host "=== SOAK RESULTS ($Iterations iters, ~$([math]::Round($Iterations * ($PauseMs+300) / 1000))s) ==="
foreach ($k in 'regions','brand','products','storefront') {
    $t = $times[$k]
    if ($t.Count -gt 0) {
        $max = ($t | Measure-Object -Maximum).Maximum
        $avg = ($t | Measure-Object -Average).Average
        Write-Host ("{0,-11} n={1,-3} avg={2,6:N0}ms  max={3,6:N0}ms" -f $k, $t.Count, ($avg*1000), ($max*1000))
    }
}
Write-Host "log LastWriteTime before: $lastLogWrite"
Write-Host "log LastWriteTime after:  $now"
Write-Host "log ADVANCING: $($now -gt $lastLogWrite)"
if ($fails.Count -eq 0) { Write-Host "RESULT: PASS - zero failures" } else { Write-Host "RESULT: FAIL - $($fails.Count) failures:"; $fails | ForEach-Object { Write-Host "  $_" } }
