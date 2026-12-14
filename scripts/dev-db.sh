#!/usr/bin/env bash
# Local development PostgreSQL cluster (no Docker required).
# Stores data in .localpg/ inside the repo (gitignored) on port 54329,
# so it never touches a system-level Postgres installation.
set -euo pipefail

PG_BIN="${PG_BIN:-/opt/homebrew/opt/postgresql@17/bin}"
PG_DATA="$PWD/.localpg"
PG_PORT="${PG_PORT:-54329}"
PG_USER="${PG_USER:-budgettrellis}"
PG_PASS="${PG_PASS:-budgettrellis}"
PG_DB="${PG_DB:-budgettrellis}"
SOCKET_DIR="$PG_DATA/socket"
PID_FILE="$PG_DATA/postmaster.pid"

DB_URL="postgresql://${PG_USER}:${PG_PASS}@127.0.0.1:${PG_PORT}/${PG_DB}"

log() { printf '\033[1;32m[dev-db]\033[0m %s\n' "$1"; }

is_running() {
  [ -f "$PID_FILE" ] && kill -0 "$(head -1 "$PID_FILE")" 2>/dev/null
}

case "${1:-}" in
  up)
    if is_running; then
      log "already running on port ${PG_PORT}"
    else
      if [ ! -d "$PG_DATA/pg_wal" ]; then
        log "initializing cluster in ${PG_DATA}"
        "$PG_BIN/initdb" -U "$PG_USER" -A trust -E UTF8 -D "$PG_DATA" >/dev/null
        mkdir -p "$SOCKET_DIR"
      fi
      log "starting postgres on port ${PG_PORT}"
      "$PG_BIN/pg_ctl" -D "$PG_DATA" -o "-p ${PG_PORT} -k ${SOCKET_DIR} -c listen_addresses=127.0.0.1" \
        -l "$PG_DATA/postgres.log" start >/dev/null
      # Set a password so the standard URL (with password) works.
      "$PG_BIN/psql" -h 127.0.0.1 -p "$PG_PORT" -U "$PG_USER" -d postgres \
        -c "ALTER USER \"${PG_USER}\" WITH PASSWORD '${PG_PASS}';" >/dev/null
      if ! "$PG_BIN/psql" -h 127.0.0.1 -p "$PG_PORT" -U "$PG_USER" -d postgres -tAc \
        "SELECT 1 FROM pg_database WHERE datname='${PG_DB}'" | grep -q 1; then
        "$PG_BIN/createdb" -h 127.0.0.1 -p "$PG_PORT" -U "$PG_USER" "$PG_DB"
        log "created database ${PG_DB}"
      fi
    fi
    log "DATABASE_URL=${DB_URL}"
    ;;

  down)
    if is_running; then
      "$PG_BIN/pg_ctl" -D "$PG_DATA" stop -m fast >/dev/null
      log "stopped"
    else
      log "not running"
    fi
    ;;

  status)
    if is_running; then
      log "running on port ${PG_PORT}"
    else
      log "not running"
    fi
    ;;

  destroy)
    if is_running; then
      "$PG_BIN/pg_ctl" -D "$PG_DATA" stop -m fast >/dev/null || true
    fi
    rm -rf "$PG_DATA"
    log "cluster removed"
    ;;

  url)
    echo "$DB_URL"
    ;;

  *)
    echo "Usage: $0 {up|down|status|destroy|url}"
    echo "Env overrides: PG_BIN PG_PORT PG_USER PG_PASS PG_DB"
    exit 1
    ;;
esac
