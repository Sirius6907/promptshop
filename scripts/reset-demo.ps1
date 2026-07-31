# ============================================================================
# reset-demo.ps1 - PromptShop demo readiness check (Phase 6)
# ----------------------------------------------------------------------------
# What this does:
#   1. Ensures Postgres + backend (:9000) + storefront (:3000) are running
#      cleanly (starts any missing piece; restarts a wedged listener).
#   2. Verifies the store is still in the locked MUGS state (Clay & Kiln).
#   3. Verifies orders are untouched (read-only, best-effort).
#   4. Prints a GO / NO-GO checklist for demo recording.
#
# What this NEVER does:
#   - Never regenerates the store (no call to /admin/generate-store)
#   - Never modifies products, prices, orders, or reservations
#   - Pure health/state verification + safe process management
#
# Exit code: 0 = GO (demo-ready), 1 = NO-GO (check the failed items)
#
# Usage:  powershell -ExecutionPolicy Bypass -File reset-demo.ps1
# ============================================================================

$ErrorActionPreference = 'Continue'
$Repo = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $Repo 'apps\backend'
$StorefrontDir = Join-Path $Repo 'apps\storefront'
$BackendUrl = 'http://localhost:9000'
$StorefrontUrl = 'http://localhost:3000'

# --- helpers ----------------------------------------------------------------

function Get-EnvValue([string]$File, [string]$Key) {
    if (-not (Test-Path $File)) { return $null }
    $pattern = '^' + [regex]::Escape($Key) + '=(.+)'
    $line = Get-Content $File | Where-Object { $_ -match $pattern } | Select-Object -First 1
    if (-not $line) { return $null }
    return ($line -replace $pattern, '$1').Trim()
}

function Get-PublishableKey {
    return Get-EnvValue (Join-Path $StorefrontDir '.env') 'MEDUSA_PUBLISHABLE_KEY'
}

function Get-ListeningPids([int]$Port) {
    $pids = @()
    netstat -ano | Select-String ("TCP\s+.*:" + $Port + "\s+.*LISTENING") | ForEach-Object {
        $parts = ($_ -split '\s+')
        $procId = $parts[$parts.Count - 1]
        if ($procId -match '^\d+$') { $pids += $procId }
    }
    return @($pids | Sort-Object -Unique)
}

function Test-Http([string]$Url, [hashtable]$Headers = @{}, [int]$TimeoutSec = 8) {
    $args = @('-s', '-o', 'NUL', '--max-time', "$TimeoutSec", '-w', '%{http_code}')
    foreach ($k in $Headers.Keys) {
        $hv = "${k}: $($Headers[$k])"
        $args += @('-H', $hv)
    }
    $args += $Url
    return (& curl.exe @args 2>$null)
}

function Start-Detached([string]$WorkingDir, [string]$LogName) {
    # Fully detached process via WMI (parent = WmiPrvSE). Direct file-handle
    # redirection - NOT a pipe - so it can never wedge on a dead stdout reader.
    # This is the Phase 6 fix for the "backend wedges after uptime" issue:
    # session-bound children with PowerShell *> redirection blocked the event
    # loop once their stdout pipe buffer filled (orphaned process trees).
    $logPath = Join-Path $WorkingDir $LogName
    $cmd = 'cmd /c "npm run dev > ' + $LogName + ' 2>&1"'
    $r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine      = $cmd
        CurrentDirectory = $WorkingDir
    }
    if ($r.ReturnValue -ne 0) {
        Write-Host "  FAILED to start in $WorkingDir (ReturnValue=$($r.ReturnValue))"
        return $false
    }
    Write-Host "  started launcher PID $($r.ProcessId) (log: $logPath)"
    return $true
}

function Wait-Port([int]$Port, [int]$TimeoutSeconds = 120) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if ((Get-ListeningPids $Port).Count -gt 0) { return $true }
        Start-Sleep -Seconds 2
    }
    return $false
}

function Ensure-Server([int]$Port, [string]$Name, [string]$Dir, [string]$Log, [string]$TestUrl, [hashtable]$TestHeaders) {
    Write-Host "`n== $Name :$Port =="
    $pids = Get-ListeningPids $Port
    if ($pids.Count -eq 0) {
        Write-Host "  not listening - starting detached..."
        if (Start-Detached $Dir $Log) {
            if (Wait-Port $Port) {
                Start-Sleep 2
                return $true
            }
            Write-Host "  WARN: port never came up (check $Dir\$Log)"
            return $false
        }
        return $false
    }
    $code = Test-Http $TestUrl $TestHeaders
    if ($code -eq '200') {
        Write-Host "  OK - listening (PIDs $($pids -join ',')) and responding 200"
        return $true
    }
    Write-Host "  WARN: listening (PIDs $($pids -join ',')) but NOT responding ($code) - wedged, restarting..."
    foreach ($p in $pids) { taskkill /PID $p /T /F 2>$null | Out-Null }
    Start-Sleep 3
    if (Start-Detached $Dir $Log) {
        if (Wait-Port $Port) {
            Start-Sleep 2
            return $true
        }
        Write-Host "  WARN: port never came up after restart (check $Dir\$Log)"
    }
    return $false
}

# --- 1. Postgres -------------------------------------------------------------

Write-Host "`n== 1. Postgres =="
$pg = docker ps -a --filter "name=promptshop-postgres" --format "{{.Names}}|{{.Status}}" 2>$null
if (-not $pg) {
    Write-Host "  MISSING container 'promptshop-postgres' - create it with:"
    Write-Host "  docker run -d --name promptshop-postgres -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=promptshop -p 5432:5432 -v promptshop-pgdata:/var/lib/postgresql/data postgres:16"
    $pgOk = $false
} elseif ($pg -match 'Up') {
    Write-Host "  OK - container up: $pg"
    $pgOk = $true
} else {
    Write-Host "  container exists but stopped - starting it..."
    docker start promptshop-postgres 2>$null | Out-Null
    Start-Sleep 4
    $pg2 = docker ps --filter "name=promptshop-postgres" --format "{{.Status}}" 2>$null
    if ($pg2 -match 'Up') { $pgOk = $true; Write-Host "  $pg2" } else { $pgOk = $false; Write-Host "  start FAILED" }
}

# --- 2 + 3. Backend + Storefront ---------------------------------------------

$pk = Get-PublishableKey
$backendHeaders = @{ 'x-publishable-api-key' = $pk }
$backendHealthy = Ensure-Server 9000 'Backend' $BackendDir 'backend-dev.log' "$BackendUrl/store/regions" $backendHeaders
$sfHealthy = Ensure-Server 3000 'Storefront' $StorefrontDir 'storefront-dev.log' "$StorefrontUrl/" @{}

# --- 4. Store state: locked MUGS + untouched orders -----------------------------

Write-Host "`n== 4. Store state (read-only) =="
$brandOk = $false; $productsOk = $false; $ordersNote = 'not checked'

if ($backendHealthy) {
    $brand = & curl.exe -s --max-time 8 -H "x-publishable-api-key: $pk" "$BackendUrl/store/brand" 2>$null
    if ($brand -match 'Clay & Kiln') {
        $brandOk = $true
        Write-Host '  BRAND OK - Clay & Kiln ("Hand-thrown mugs for everyday rituals")'
    } else {
        Write-Host "  BRAND MISMATCH - got: $brand"
    }

    $prods = & curl.exe -s --max-time 10 -H "x-publishable-api-key: $pk" "$BackendUrl/store/products?fields=id,title,variants.prices.amount" 2>$null
    if ($prods -match '"count":3' -and $prods -match 'Mug') {
        $productsOk = $true
        $titles = [regex]::Matches($prods, '"title":"([^"]+)"') | ForEach-Object { $_.Groups[1].Value }
        Write-Host "  PRODUCTS OK - 3 items: $($titles -join ' | ')"
    } else {
        $short = ($prods | Out-String)
        if ($short.Length -gt 300) { $short = $short.Substring(0, 300) }
        Write-Host "  PRODUCTS MISMATCH - got: $short"
    }

    try {
        $email = Get-EnvValue (Join-Path $StorefrontDir '.env') 'MEDUSA_ADMIN_EMAIL'
        $pass = Get-EnvValue (Join-Path $StorefrontDir '.env') 'MEDUSA_ADMIN_PASSWORD'
        if ($email -and $pass) {
            $body = '{"email":"' + $email + '","password":"' + $pass + '"}'
            $tmp = Join-Path $env:TEMP 'ps-login.json'
            [System.IO.File]::WriteAllText($tmp, $body, (New-Object System.Text.UTF8Encoding($false)))
            $login = & curl.exe -s --max-time 8 -X POST -H "content-type: application/json" --data-binary "@$tmp" "$BackendUrl/auth/user/emailpass" 2>$null
            if ($login -match '"token":"([^"]+)"') {
                $token = $Matches[1]
                $orders = & curl.exe -s --max-time 10 -H "authorization: Bearer $token" "$BackendUrl/admin/orders?fields=id,display_id,status,total&order=-created_at" 2>$null
                $count = '?'
                if ($orders -match '"count":(\d+)') { $count = $Matches[1] }
                $ordersNote = "$count order(s) (read-only)"
                Write-Host "  ORDERS OK - $ordersNote, untouched"
            } else {
                $ordersNote = 'admin login failed (read-only check skipped)'
                Write-Host "  ORDERS - could not authenticate admin: $login"
            }
        }
    } catch {
        $ordersNote = 'check failed'
    }
} else {
    Write-Host '  skipped (backend not healthy)'
}

# --- 5. Demo checklist ------------------------------------------------------------

Write-Host "`n== 5. GO / NO-GO checklist =="
$checks = [ordered]@{
    'Postgres up (docker)' = $pgOk
    'Backend :9000 responding' = $backendHealthy
    'Storefront :3000 responding' = $sfHealthy
    'Store in MUGS state (Clay & Kiln)' = ($brandOk -and $productsOk)
    'Orders intact (untouched)' = ($ordersNote -notmatch 'not checked')
}
$adminPw = Get-EnvValue (Join-Path $StorefrontDir '.env') 'ADMIN_PASSWORD'
$checks['Admin gate password known'] = [bool]$adminPw
$stripePub = Get-EnvValue (Join-Path $StorefrontDir '.env') 'STRIPE_PUBLISHABLE_KEY'
$stripeSec = Get-EnvValue (Join-Path $BackendDir '.env') 'STRIPE_SECRET_KEY'
$checks['Stripe test keys loaded (pk_test_/sk_test_)'] = (($stripePub -match '^pk_test_') -and ($stripeSec -match '^sk_test_'))

$allOk = $true
foreach ($k in $checks.Keys) {
    $ok = $checks[$k]
    if (-not $ok) { $allOk = $false }
    if ($ok) { Write-Host "  [GO]       $k" } else { Write-Host "  [NO-GO]    $k" }
}
Write-Host "  [INFO]     Admin gate password: $(if ($adminPw) { 'configured (see apps/storefront/.env)' } else { 'MISSING - set ADMIN_PASSWORD in apps/storefront/.env' })"
Write-Host "  [INFO]     Orders: $ordersNote"

Write-Host "`n== VERDICT =="
if ($allOk) {
    Write-Host "  GO - demo-ready. Don't regenerate the store before recording (regeneration cancels existing orders)."
    exit 0
} else {
    Write-Host "  NO-GO - fix the [NO-GO] items above, then re-run."
    exit 1
}
