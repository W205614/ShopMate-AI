param(
  [Parameter(Mandatory)]
  [ValidatePattern('^[a-z0-9][a-z0-9-]{0,37}$')]
  [string]$Batch,
  [Parameter(Mandatory)]
  [ValidateSet('gpt-6-luna', 'gpt-6-sol')]
  [string]$Model,
  [Parameter(Mandatory)]
  [ValidatePattern('^[a-z0-9][a-z0-9._-]{0,60}$')]
  [string]$ImageTag,
  [string]$EvidenceDirectory = '.delivery/ai-evaluation',
  [ValidatePattern('^H\d{2}(,H\d{2})*$')]
  [string]$CaseIds,
  [switch]$LocalSource
)

$ErrorActionPreference = 'Stop'
$projectDir = Split-Path -Parent $PSScriptRoot
Push-Location $projectDir
try {
  $evidence = (New-Item -ItemType Directory -Path $EvidenceDirectory -Force).FullName
  $report = Join-Path $evidence "$Batch.json"
  if (Test-Path -LiteralPath $report) { throw 'The batch report already exists' }
  $gatewayTokenFile = Join-Path $evidence 'proxy-token'
  if (-not (Test-Path -LiteralPath $gatewayTokenFile)) {
    [IO.File]::WriteAllText($gatewayTokenFile, [Guid]::NewGuid().ToString('N'))
  }

  $composeProject = "shopmate-eval-$Batch"
  $env:AI_ACCEPTANCE_PROXY_TOKEN = [IO.File]::ReadAllText($gatewayTokenFile)
  $env:AI_ACCEPTANCE_BUDGET_PATH = $evidence
  $env:AI_ACCEPTANCE_LEDGER_BATCH = $Batch
  $env:ACCEPTANCE_TAG = $ImageTag
  $env:ACCEPTANCE_LEGACY_COMMANDS = 'false'
  $env:APP_PORT = '18145'
  $env:APP_ORIGINS = 'http://127.0.0.1:18145'
  $env:ADMIN_PASSWORD = 'OfflineEval123!'
  $env:LLM_MODEL_ID = $Model
  $env:AI_ACCEPTANCE_ALLOWED = '1'
  $env:PLAYWRIGHT_BASE_URL = $env:APP_ORIGINS
  $env:E2E_ADMIN_PASSWORD = $env:ADMIN_PASSWORD
  $env:AI_ACCEPTANCE_CONTAINER = "$composeProject-api-1"
  $env:AI_ACCEPTANCE_PROXY_URL = 'http://127.0.0.1:18102'
  $env:AI_QUALITY_MODE = 'live'
  $env:AI_QUALITY_SUITE = 'holdout'
  $env:AI_QUALITY_CASE_IDS = $CaseIds
  $env:AI_ACCEPTANCE_REPORT = $report
  $compose = @(
    'compose', '-p', $composeProject, '-f', 'compose.yaml',
    '-f', 'deploy/compose.acceptance.yaml', '-f', 'deploy/compose.quality-live.yaml'
  )
  if ($LocalSource) {
    $overlay = Join-Path $evidence 'local-overlay.yaml'
    @'
services:
  api:
    volumes:
      - ./backend/src:/app/backend/src:ro
      - ./backend/scripts:/app/backend/scripts:ro
  provider:
    volumes:
      - ./backend/scripts:/app/backend/scripts:ro
      - ./backend/src:/app/backend/src:ro
'@ | Set-Content -LiteralPath $overlay -Encoding utf8
    $compose += '-f', $overlay
  }
  $evaluationExit = 1
  try {
    & docker @compose up -d --no-build --wait
    if ($LASTEXITCODE -ne 0) { throw 'Live evaluation deployment failed to start' }
    & node backend/scripts/ai-quality.mjs
    $evaluationExit = $LASTEXITCODE
  } finally {
    & docker @compose stop
    if ($LASTEXITCODE -ne 0) { throw 'Live evaluation deployment failed to stop' }
  }
  exit $evaluationExit
} finally {
  Pop-Location
}
