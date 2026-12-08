param(
  [ValidateSet('All', 'Frontend', 'Backend', 'E2E', 'Staging')]
  [string]$Mode = 'All',
  [string]$StagingUrl = ''
)

$ErrorActionPreference = 'Continue'
$RootDir = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$FrontendDir = Join-Path $RootDir 'MotoFIX-Frontend'
$BackendDir = Join-Path $RootDir 'IE104-InternetVaCongNgheWeb-Backend'

function Invoke-FrontendChecks {
  Write-Host '=== 1. FRONTEND: TYPECHECK, LINT, VITEST COVERAGE & BUILD ===' -ForegroundColor Cyan
  Push-Location $FrontendDir
  try {
    npm run typecheck
    if ($LASTEXITCODE -ne 0) { throw 'Frontend typecheck failed' }

    npm run lint
    if ($LASTEXITCODE -ne 0) { throw 'Frontend lint failed' }

    npx vitest run --maxWorkers=2 --coverage
    if ($LASTEXITCODE -ne 0) { throw 'Frontend Vitest failed' }

    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
  } finally {
    Pop-Location
  }
}

function Start-EphemeralPostGis([string]$ContainerName, [int]$Port, [bool]$SeedData) {
  docker info --format '{{.ServerVersion}}' | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw 'Docker Desktop is not running. Please start Docker Desktop first.'
  }

  $null = docker rm -f $ContainerName 2>&1
  docker run -d --name $ContainerName `
    -e POSTGRES_DB=postgres `
    -e POSTGRES_USER=motofix_ci `
    -e POSTGRES_PASSWORD=motofix_ci_password `
    -p "127.0.0.1:${Port}:5432" `
    postgis/postgis:16-3.4 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Failed to start Docker PostGIS container' }

  $pgReady = $false
  for ($i = 0; $i -lt 30; $i++) {
    $null = docker exec $ContainerName pg_isready -U motofix_ci -d postgres 2>&1
    if ($LASTEXITCODE -eq 0) { $pgReady = $true; break }
    Start-Sleep -Seconds 2
  }
  if (-not $pgReady) { throw 'Ephemeral Postgres did not become ready in time' }

  Push-Location $BackendDir
  try {
    docker exec -e PGPASSWORD=motofix_ci_password $ContainerName psql -U motofix_ci -d postgres -v ON_ERROR_STOP=1 -c 'DROP DATABASE IF EXISTS motofix_ci;'
    docker exec -e PGPASSWORD=motofix_ci_password $ContainerName psql -U motofix_ci -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE motofix_ci TEMPLATE template0 ENCODING 'UTF8';"
    Get-Content -Raw 'docs\motofix\supabase-staging-init.sql' | docker exec -i -e PGPASSWORD=motofix_ci_password $ContainerName psql -U motofix_ci -d motofix_ci -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw 'Failed to initialize motofix_ci schema' }

    if ($SeedData) {
      Get-Content -Raw 'docs\motofix\supabase-staging-seed.sql' | docker exec -i -e PGPASSWORD=motofix_ci_password $ContainerName psql -U motofix_ci -d motofix_ci -v ON_ERROR_STOP=1
      if ($LASTEXITCODE -ne 0) { throw 'Failed to seed motofix_ci data' }
    }
  } finally {
    Pop-Location
  }
}

function New-RandomBase64Secret {
  $bytes = New-Object byte[] 64
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  return [Convert]::ToBase64String($bytes)
}

function Invoke-BackendChecks {
  Write-Host '=== 2. BACKEND: UNIT + INTEGRATION TESTS + JACOCO + PACKAGE ===' -ForegroundColor Cyan
  $container = 'motofix-local-verify-pg'
  $port = 55433
  Push-Location $BackendDir
  try {
    Start-EphemeralPostGis -ContainerName $container -Port $port -SeedData $false

    $env:JWT_SECRET = New-RandomBase64Secret
    $env:DB_URL = "jdbc:postgresql://127.0.0.1:${port}/motofix_ci"
    $env:DB_USERNAME = 'motofix_ci'
    $env:DB_PASSWORD = 'motofix_ci_password'
    $env:AUTH_TEST_DB_URL = "jdbc:postgresql://127.0.0.1:${port}/motofix_ci"
    $env:AUTH_TEST_DB_USERNAME = 'motofix_ci'
    $env:AUTH_TEST_DB_PASSWORD = 'motofix_ci_password'
    $env:SUPABASE_URL = 'https://ci-placeholder.supabase.co'
    $env:SUPABASE_KEY = 'ci-placeholder-key-not-used'
    $env:SUPABASE_BUCKET_IMAGES = 'booking-images'
    $env:SUPABASE_BUCKET_VIDEOS = 'booking-videos'
    $env:SUPABASE_BUCKET_PROVIDER_DOCUMENTS = 'provider-documents'
    $env:BOOKING_OFFER_TTL = '30m'
    $env:MAPBOX_ACCESS_TOKEN = ''
    $env:AUTH_CORS_ALLOWED_ORIGINS = 'http://localhost:5173'

    Remove-Item -Force 'target\jacoco.exec' -ErrorAction SilentlyContinue
    .\mvnw.cmd -B test jacoco:report
    if ($LASTEXITCODE -ne 0) { throw 'Backend test suite failed' }

    .\mvnw.cmd -B package -DskipTests
    if ($LASTEXITCODE -ne 0) { throw 'Backend package failed' }
  } finally {
    $null = docker rm -f $container 2>&1
    Pop-Location
  }
}

function Invoke-LocalFullStackE2E {
  Write-Host '=== 3. FULL-STACK E2E (ISOLATED DOCKER POSTGIS + PLAYWRIGHT) ===' -ForegroundColor Cyan
  $container = 'motofix-local-e2e-pg'
  $pgPort = 55434
  $bePort = 8089
  $fePort = 4175
  $beProc = $null
  $feProc = $null

  try {
    Start-EphemeralPostGis -ContainerName $container -Port $pgPort -SeedData $true

    $jar = Get-ChildItem (Join-Path $BackendDir 'target\motofix-*.jar') | Where-Object { $_.Name -notlike '*.original' } | Select-Object -First 1
    if (-not $jar) { throw 'Backend JAR not found. Run -Mode Backend first.' }

    $env:JWT_SECRET = New-RandomBase64Secret
    $env:SPRING_PROFILES_ACTIVE = 'dev'
    $env:DB_URL = "jdbc:postgresql://127.0.0.1:${pgPort}/motofix_ci"
    $env:DB_USERNAME = 'motofix_ci'
    $env:DB_PASSWORD = 'motofix_ci_password'
    $env:SUPABASE_URL = 'https://ci-placeholder.supabase.co'
    $env:SUPABASE_KEY = 'ci-placeholder-key-not-used'
    $env:SUPABASE_BUCKET_IMAGES = 'booking-images'
    $env:SUPABASE_BUCKET_VIDEOS = 'booking-videos'
    $env:SUPABASE_BUCKET_PROVIDER_DOCUMENTS = 'provider-documents'
    $env:BOOKING_OFFER_TTL = '30m'
    $env:MAPBOX_ACCESS_TOKEN = ''
    $env:AUTH_CORS_ALLOWED_ORIGINS = "http://localhost:${fePort},http://127.0.0.1:${fePort}"

    $beProc = Start-Process -FilePath 'java' -ArgumentList '-jar', $jar.FullName, "--server.port=${bePort}" -WorkingDirectory $BackendDir -PassThru -WindowStyle Hidden

    $healthy = $false
    for ($i = 0; $i -lt 30; $i++) {
      try {
        $res = Invoke-WebRequest -Uri "http://127.0.0.1:${bePort}/health" -UseBasicParsing -TimeoutSec 2
        if ($res.StatusCode -eq 200) { $healthy = $true; break }
      } catch {}
      Start-Sleep -Seconds 2
    }
    if (-not $healthy) { throw 'Temporary Backend did not become healthy' }

    $env:VITE_API_PROXY_TARGET = "http://127.0.0.1:${bePort}"
    $env:VITE_WS_PROXY_TARGET = "http://127.0.0.1:${bePort}"
    $feProc = Start-Process -FilePath 'cmd.exe' -ArgumentList '/c', "npx vite preview --port ${fePort} --strictPort" -WorkingDirectory $FrontendDir -PassThru -WindowStyle Hidden
    Start-Sleep -Seconds 3

    Push-Location $FrontendDir
    try {
      $env:E2E_BASE_URL = "http://localhost:${fePort}"
      npx playwright test tests/e2e/admin-routing.spec.ts
      if ($LASTEXITCODE -ne 0) { throw 'Playwright admin-routing.spec.ts failed' }

      node scripts/run-final-e2e.mjs
      if ($LASTEXITCODE -ne 0) { throw 'Playwright run-final-e2e.mjs failed' }
    } finally {
      Pop-Location
    }
  } finally {
    if ($feProc -and -not $feProc.HasExited) { Stop-Process -Id $feProc.Id -Force -ErrorAction SilentlyContinue }
    if ($beProc -and -not $beProc.HasExited) { Stop-Process -Id $beProc.Id -Force -ErrorAction SilentlyContinue }
    $null = docker rm -f $container 2>&1
  }
}

function Invoke-StagingE2E {
  if (-not $StagingUrl) {
    throw 'Please pass -StagingUrl https://<your-vercel-preview-url> to run Staging E2E.'
  }
  Write-Host "=== 4. LIVE STAGING E2E ($StagingUrl) ===" -ForegroundColor Cyan
  Push-Location $FrontendDir
  try {
    $env:E2E_BASE_URL = $StagingUrl
    $env:E2E_EVIDENCE_DIR = 'docs/final-testing/evidence-staging'
    npx playwright test tests/e2e/admin-routing.spec.ts
    if ($LASTEXITCODE -ne 0) { throw 'Staging admin-routing.spec.ts failed' }

    node scripts/run-final-e2e.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Staging run-final-e2e.mjs failed' }
  } finally {
    Pop-Location
  }
}

switch ($Mode) {
  'Frontend' { Invoke-FrontendChecks }
  'Backend'  { Invoke-BackendChecks }
  'E2E'      { Invoke-LocalFullStackE2E }
  'Staging'  { Invoke-StagingE2E }
  'All'      {
    Invoke-FrontendChecks
    Invoke-BackendChecks
    Invoke-LocalFullStackE2E
  }
}

Write-Host '=== DONE! Reports ready for screenshots: ===' -ForegroundColor Green
Write-Host " - FE Coverage: $FrontendDir\coverage\index.html"
Write-Host " - BE JaCoCo:   $BackendDir\target\site\jacoco\index.html"
Write-Host " - E2E Report:  $FrontendDir\docs\final-testing\FINAL_TESTING_REPORT.md"
Write-Host " - Screenshots: $FrontendDir\docs\final-testing\evidence\"
