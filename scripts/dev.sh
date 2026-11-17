#!/usr/bin/env bash
# Run the development stack (backend + PostgreSQL) with Docker or Podman Compose.
# Works on Linux, macOS and Windows (Git Bash / WSL). Native Windows: use scripts/dev.ps1.
#
# Usage: scripts/dev.sh [up|down|restart|logs|status|ps|shell|reset] [--tools]
#   up       build and start in the background (default)
#   down     stop and remove the containers (keeps the database volume)
#   restart  down, then up
#   logs     follow the backend logs
#   status   show container status
#   shell    open a shell inside the backend container
#   reset    down and DELETE the database volume (asks first)
#   --tools  also start Adminer (http://localhost:8080)
# Force an engine with CONTAINER_ENGINE=docker or CONTAINER_ENGINE=podman.
set -euo pipefail

cd "$(dirname "$0")/.."
COMPOSE_FILE="compose.dev.yaml"

cmd="up"
tools=0
for arg in "$@"; do
  case "$arg" in
    --tools) tools=1 ;;
    up | down | restart | logs | status | ps | shell | reset) cmd="$arg" ;;
    -h | --help) sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown argument: $arg (try --help)" >&2; exit 1 ;;
  esac
done

# --- pick the container engine and its compose command
compose=()
pick() {
  case "$1" in
    docker)
      command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1 && compose=(docker compose) ;;
    podman)
      if command -v podman >/dev/null 2>&1 && podman compose version >/dev/null 2>&1; then
        compose=(podman compose)
      elif command -v podman-compose >/dev/null 2>&1; then
        compose=(podman-compose)
      fi ;;
  esac
}
if [ -n "${CONTAINER_ENGINE:-}" ]; then
  pick "$CONTAINER_ENGINE"
else
  pick docker
  [ ${#compose[@]} -gt 0 ] || pick podman
fi
if [ ${#compose[@]} -eq 0 ]; then
  echo "No working Docker Compose or Podman Compose found. Install Docker or Podman first." >&2
  exit 1
fi
echo "Using: ${compose[*]}"

# --- .env
if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example."
fi
if grep -q "change this" .env; then
  echo "Edit .env first: POSTGRES_USER, POSTGRES_PASSWORD, JWT_ACCESS_SECRET and JWT_REFRESH_SECRET still hold placeholders." >&2
  exit 1
fi

c() {
  if [ "$tools" -eq 1 ]; then
    "${compose[@]}" -f "$COMPOSE_FILE" --profile tools "$@"
  else
    "${compose[@]}" -f "$COMPOSE_FILE" "$@"
  fi
}

case "$cmd" in
  up)
    c up -d --build
    echo
    echo "API:   http://localhost:3000/api/v1   (health: http://localhost:3000/health/live)"
    echo "Docs:  http://localhost:3000/docs"
    echo "Logs:  scripts/dev.sh logs"
    ;;
  down) c down ;;
  restart) c down; c up -d --build ;;
  logs) c logs -f backend ;;
  status | ps) c ps ;;
  shell) c exec backend sh ;;
  reset)
    read -r -p "This deletes the development database volume. Continue? [y/N] " answer
    case "$answer" in
      y | Y | yes) c down -v ;;
      *) echo "Cancelled." ;;
    esac
    ;;
esac
