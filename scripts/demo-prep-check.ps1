$ErrorActionPreference = 'Continue'
cd C:\Users\opcha\.openclaw\workspace\promptshop
Write-Host "=== health ==="
$envLine = Get-Content "apps\storefront\.env" | Where-Object { $_ -like 'MEDUSA_PUBLISHABLE_KEY=*' }
$pk = $envLine.Substring($envLine.IndexOf('=') + 1).Trim()
curl.exe -s -o NUL --max-time 8 -w "backend brand: %{http_code} %{time_total}s`n" -H "x-publishable-api-key: $pk" "http://localhost:9000/store/brand"
curl.exe -s -o NUL --max-time 8 -w "storefront: %{http_code} %{time_total}s`n" "http://localhost:3000/"
Write-Host ""
Write-Host "=== storefront pages ==="
Get-ChildItem apps\storefront\app -Recurse -File -Filter "page.tsx" | ForEach-Object { $_.FullName.Replace('C:\Users\opcha\.openclaw\workspace\promptshop\', '') }
Write-Host ""
Write-Host "=== admin dir files ==="
Get-ChildItem apps\storefront\app\admin -Recurse -File | ForEach-Object { $_.FullName.Replace('C:\Users\opcha\.openclaw\workspace\promptshop\', '') }
