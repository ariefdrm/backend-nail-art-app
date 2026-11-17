<#
.SYNOPSIS
  Run the development stack (backend + PostgreSQL) with Docker or Podman Compose on Windows
  (also works with PowerShell 7 on Linux/macOS).
.DESCRIPTION
  scripts\dev.ps1 [up|down|restart|logs|status|shell|reset] [-Tools]
    up       build and start in the background (default)
    down     stop and remove the containers (keeps the database volume)
    restart  down, then up
    logs     follow the backend logs
    status   show container status
    shell    open a shell inside the backend container
    reset    down and DELETE the database volume (asks first)
    -Tools   also start Adminer (http://localhost:8080)
  Force an engine with $env:CONTAINER_ENGINE = "docker" or "podman".
#>
param(
  [ValidateSet("up", "down", "restart", "logs", "status", "shell", "reset")]
  [string]$Command = "up",
  [switch]$Tools
)

$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
$ComposeFile = "compose.dev.yaml"

function Test-Cmd($name, [string[]]$arguments) {
  if (-not (Get-Command $name -ErrorAction SilentlyContinue)) { return $false }
  & $name @arguments *> $null
  return ($LASTEXITCODE -eq 0)
}

function Find-Compose($engine) {
  switch ($engine) {
    "docker" { if (Test-Cmd "docker" @("compose", "version")) { return @("docker", "compose") } }
    "podman" {
      if (Test-Cmd "podman" @("compose", "version")) { return @("podman", "compose") }
      if (Get-Command "podman-compose" -ErrorAction SilentlyContinue) { return @("podman-compose") }
    }
  }
  return $null
}

if ($env:CONTAINER_ENGINE) {
  $compose = Find-Compose $env:CONTAINER_ENGINE
} else {
  $compose = Find-Compose "docker"
  if (-not $compose) { $compose = Find-Compose "podman" }
}
if (-not $compose) {
  Write-Error "No working Docker Compose or Podman Compose found. Install Docker Desktop or Podman first."
}
Write-Host "Using: $($compose -join ' ')"

if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Write-Host "Created .env from .env.example."
}
if (Select-String -Path ".env" -Pattern "change this" -Quiet) {
  Write-Error "Edit .env first: POSTGRES_USER, POSTGRES_PASSWORD, JWT_ACCESS_SECRET and JWT_REFRESH_SECRET still hold placeholders."
}

function Invoke-Compose([string[]]$composeArgs) {
  $full = @()
  if ($compose.Count -gt 1) { $full += $compose[1..($compose.Count - 1)] }
  $full += @("-f", $ComposeFile)
  if ($Tools) { $full += @("--profile", "tools") }
  $full += $composeArgs
  & $compose[0] @full
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

switch ($Command) {
  "up" {
    Invoke-Compose @("up", "-d", "--build")
    Write-Host ""
    Write-Host "API:   http://localhost:3000/api/v1   (health: http://localhost:3000/health/live)"
    Write-Host "Docs:  http://localhost:3000/docs"
    Write-Host "Logs:  scripts\dev.ps1 logs"
  }
  "down" { Invoke-Compose @("down") }
  "restart" { Invoke-Compose @("down"); Invoke-Compose @("up", "-d", "--build") }
  "logs" { Invoke-Compose @("logs", "-f", "backend") }
  "status" { Invoke-Compose @("ps") }
  "shell" { Invoke-Compose @("exec", "backend", "sh") }
  "reset" {
    $answer = Read-Host "This deletes the development database volume. Continue? [y/N]"
    if ($answer -match "^(y|yes)$") { Invoke-Compose @("down", "-v") } else { Write-Host "Cancelled." }
  }
}
