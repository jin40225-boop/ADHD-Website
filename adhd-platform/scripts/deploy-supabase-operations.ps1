param(
  [string]$AccessToken = $env:SUPABASE_ACCESS_TOKEN,
  [switch]$SkipMigration,
  [switch]$SkipFunctions
)
$ErrorActionPreference = 'Stop'
if ([string]::IsNullOrWhiteSpace($AccessToken)) { throw 'SUPABASE_ACCESS_TOKEN is required.' }
$root = Split-Path -Parent $PSScriptRoot
$envLine = Get-Content (Join-Path $root '.env') | Where-Object { $_ -match '^VITE_SUPABASE_URL=' } | Select-Object -First 1
if (-not $envLine) { throw 'VITE_SUPABASE_URL is missing from .env.' }
$projectUrl = (($envLine -split '=', 2)[1]).Trim().Trim('"')
$projectRef = ([uri]$projectUrl).Host.Split('.')[0]
$headers = @{ Authorization = "Bearer $AccessToken" }

$projects = Invoke-RestMethod -Headers $headers -Uri 'https://api.supabase.com/v1/projects' -Method Get
if (-not ($projects | Where-Object { $_.id -eq $projectRef })) { throw "Project $projectRef is not accessible with this token." }

if (-not $SkipMigration) {
  $migrationPath = Join-Path $root 'supabase\migrations\20260723000001_admin_operations_hub.sql'
  $migration = Get-Content -Raw -Encoding UTF8 $migrationPath
  $historyCheck = @{ query = "select version from supabase_migrations.schema_migrations where version = '20260723000001'"; read_only = $true } | ConvertTo-Json -Compress
  $history = Invoke-RestMethod -Headers $headers -ContentType 'application/json' -Uri "https://api.supabase.com/v1/projects/$projectRef/database/query" -Method Post -Body $historyCheck
  if (-not $history) {
    $sql = "begin;`n$migration`ninsert into supabase_migrations.schema_migrations(version, name, statements) values ('20260723000001', 'admin_operations_hub', array['Applied from repository migration 20260723000001_admin_operations_hub.sql']);`ncommit;"
    $payload = @{ query = $sql; read_only = $false } | ConvertTo-Json -Depth 3 -Compress
    Invoke-RestMethod -Headers $headers -ContentType 'application/json' -Uri "https://api.supabase.com/v1/projects/$projectRef/database/query" -Method Post -Body $payload | Out-Null
  }
}

if (-not $SkipFunctions) {
  # 用 CLI 部署才會把 ../_shared/ 的共用檔一起打包；只上傳單一 index.ts 會在執行時找不到匯入。
  # 這幾支都維持 verify_jwt = true（CLI 預設值，config.toml 沒有覆寫它們）。
  # 寄信函式讀不到寄信測試欄位會全部拒寄，所以變更檔還沒套用就先停在這裡。
  $columnCheck = @{ query = "select 1 as ok from information_schema.columns where table_schema = 'public' and table_name = 'app_settings' and column_name = 'mail_sandbox'"; read_only = $true } | ConvertTo-Json -Compress
  $column = Invoke-RestMethod -Headers $headers -ContentType 'application/json' -Uri "https://api.supabase.com/v1/projects/$projectRef/database/query" -Method Post -Body $columnCheck
  if (-not $column) { throw 'Migration 20261223000051 is not applied yet. Apply it before deploying mail functions.' }
  $previousToken = $env:SUPABASE_ACCESS_TOKEN
  $env:SUPABASE_ACCESS_TOKEN = $AccessToken
  Push-Location $root
  try {
    foreach ($slug in @('submit-registration', 'send-email', 'send-email-v2', 'send-instructor-invite', 'gmail-sync', 'team-invite')) {
      npx --yes supabase functions deploy $slug --project-ref $projectRef
      if ($LASTEXITCODE -ne 0) { throw "Deploy $slug failed (exit $LASTEXITCODE)." }
      Write-Host "Deployed $slug"
    }
  } finally {
    Pop-Location
    $env:SUPABASE_ACCESS_TOKEN = $previousToken
  }
}

Write-Host "Supabase operations deployment complete for $projectRef."
