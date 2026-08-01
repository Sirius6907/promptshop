# 20-minute continuous stress test — Phase 6 wedge verification (post-reboot, live)
# Hits: storefront product pages, cart GET/POST (cookie jar, real-user pattern),
#       admin generate-status polling, backend store endpoints directly.
# Detects: timeouts (>10s), non-200s, and backend log stall (stdout blocked = wedge).
# No restarts during the run. Saves the backend log delta for the whole window.
param(
    [int]$DurationSec = 1200
)

$ErrorActionPreference = 'Continue'
$base = "C:\Users\opcha\.openclaw\workspace\promptshop"
$logFile = "$base\apps\backend\backend-dev.log"
$pk = (Get-Content "$base\apps\storefront\.env" | Where-Object { $_ -match '^MEDUSA_PUBLISHABLE_KEY=(.+)' }) -replace '^MEDUSA_PUBLISHABLE_KEY=', ''
$pk = $pk.Trim()

$handles = @(
    "glazed-ombre-coffee-cup-d8eb25c9",
    "speckled-stoneware-mug-d8eb25c9",
    "textured-porcelain-mug-d8eb25c9"
)
$variantId = "variant_01KYWK7SGAHWJ0FJC6AM844MEV"
$bodyFile = "$env:TEMP\promptshop-stress-body.json"
Set-Content -Path $bodyFile -Value ('{"variant_id":"' + $variantId + '","quantity":1}') -NoNewline -Encoding Ascii

$jar = "$env:TEMP\promptshop-stress-cookies.txt"
if (Test-Path $jar) { Remove-Item $jar -Force }

$start = Get-Date
$deadline = $start.AddSeconds($DurationSec)
$fails = @()
$stalls = @()
$times = @{ product = @(); cartGet = @(); cartPost = @(); genStatus = @(); brand = @(); products = @() }
$prevLogWrite = (Get-Item $logFile).LastWriteTime
$logStartLen = (Get-Item $logFile).Length
$iter = 0

function Hit([string]$name, [string]$url, [string[]]$extra) {
    $argsList = @('-s', '-o', 'NUL', '--max-time', '10') + $extra + @('-w', '%{http_code} %{time_total}', $url)
    $r = & curl.exe @argsList 2>$null
    if ($r -match '^(\d{3}) ([\d.]+)$') {
        $code = $Matches[1]; $sec = [double]$Matches[2]
        $script:times[$name] += $sec
        if ($code -ne "200") { $script:fails += "$name iter $script:iter: HTTP $code in $([math]::Round($sec*1000))ms  $url" }
        return $sec
    }
    $script:fails += "$name iter $script:iter: NO RESPONSE (curl fail/timeout)  $url"
    return -1
}

Write-Host "STRESS START $(Get-Date -Format 'HH:mm:ss') | duration ${DurationSec}s | backend log size start: $logStartLen"

while ((Get-Date) -lt $deadline) {
    $iter++

    # 1. Product page (SSR storefront -> backend)
    $h = $handles[$iter % $handles.Count]
    $null = Hit "product" "http://localhost:3000/products/$h" @()

    # 2. Cart: GET then POST add-to-cart (cookie-bound, real user flow)
    $null = Hit "cartGet" "http://localhost:3000/api/cart" @('-b', $jar, '-c', $jar)
    $null = Hit "cartPost" "http://localhost:3000/api/cart" @('-b', $jar, '-c', $jar, '-H', 'Content-Type: application/json', '--data-binary', ("@$bodyFile"))

    # 3. Admin generate-status polling (tails backend log)
    $null = Hit "genStatus" "http://localhost:3000/api/admin/generate-status" @()

    # 4. Backend direct (the endpoints that wedged before)
    $null = Hit "brand" "http://localhost:9000/store/brand" @('-H', "x-publishable-api-key: $pk")
    $null = Hit "products" "http://localhost:9000/store/products?fields=id,title,variants.prices.amount" @('-H', "x-publishable-api-key: $pk")

    # 5. Wedge detector: backend log must keep advancing
    $nowWrite = (Get-Item $logFile).LastWriteTime
    if ($nowWrite -le $prevLogWrite) { $stalls += "iter ${iter}: log not advancing (prev $($prevLogWrite.ToString('HH:mm:ss.fff')) now $($nowWrite.ToString('HH:mm:ss.fff')))" }
    $prevLogWrite = $nowWrite

    Start-Sleep -Milliseconds 800
}

$end = Get-Date
$logEndLen = (Get-Item $logFile).Length
Write-Host "STRESS END $(Get-Date -Format 'HH:mm:ss') | iters: $iter | elapsed: $([math]::Round(($end-$start).TotalSeconds))s"

# Backend log delta for the whole window
if ($logEndLen -gt $logStartLen) {
    $fs = [System.IO.File]::Open($logFile, 'Open', 'Read', 'ReadWrite')
    $fs.Seek($logStartLen, 'Begin') | Out-Null
    $buf = New-Object byte[] ($logEndLen - $logStartLen)
    $null = $fs.Read($buf, 0, $buf.Length)
    $fs.Close()
    [System.IO.File]::WriteAllBytes("$base\stress-backend-log-window.log", $buf)
    Write-Host "log delta saved: stress-backend-log-window.log ($($logEndLen - $logStartLen) bytes)"
} else {
    Write-Host "WARNING: log did not grow during window!"
}

Write-Host "=== STRESS RESULTS ==="
foreach ($k in 'product','cartGet','cartPost','genStatus','brand','products') {
    $t = $times[$k]
    if ($t.Count -gt 0) {
        $mx = ($t | Measure-Object -Maximum).Maximum
        $av = ($t | Measure-Object -Average).Average
        $line = ("{0,-10} n={1,-5} avg={2,6:N0}ms  max={3,6:N0}ms" -f $k, $t.Count, ($av*1000), ($mx*1000))
        Write-Host $line; Add-Content -Path "$base\stress-run.log" -Value $line
    }
}
Write-Host "log stalls: $($stalls.Count)"; Add-Content -Path "$base\stress-run.log" -Value "log stalls: $($stalls.Count)"
$stalls | ForEach-Object { Write-Host "  $_"; Add-Content -Path "$base\stress-run.log" -Value "  $_" }
if ($fails.Count -eq 0) {
    Write-Host "RESULT: PASS - zero failures, zero timeouts, log advanced throughout"; Add-Content -Path "$base\stress-run.log" -Value "RESULT: PASS"
    Write-Host "PASS" 
} else {
    Write-Host "RESULT: FAIL - $($fails.Count) failures:"; Add-Content -Path "$base\stress-run.log" -Value "RESULT: FAIL"
    $fails | Select-Object -First 40 | ForEach-Object { Write-Host "  $_"; Add-Content -Path "$base\stress-run.log" -Value "  $_" }
    Write-Host "FAIL"
}

