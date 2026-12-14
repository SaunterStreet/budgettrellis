#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
MODE="${BACKUP_MODE:-docker}"
BACKUP_DIR="${BACKUP_DIR:-$PWD/backups}"
KEEP_BACKUPS="${KEEP_BACKUPS:-14}"
[[ "$KEEP_BACKUPS" =~ ^[1-9][0-9]*$ ]] || { echo 'Invalid KEEP_BACKUPS' >&2; exit 1; }
mkdir -p "$BACKUP_DIR"
BACKUP_DIR="$(cd "$BACKUP_DIR" && pwd)"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DEST="$(mktemp -d "$BACKUP_DIR/.pending.XXXXXX")"
trap 'rm -rf "$DEST"' EXIT
if [ "$MODE" = docker ]; then
  docker compose exec -T postgres pg_dump -U budgettrellis -d budgettrellis -Fc > "$DEST/db.dump"
  docker compose exec -T worker tar -czf - -C /data/storage . > "$DEST/storage.tar.gz"
elif [ "$MODE" = local ]; then
  : "${DATABASE_URL:?Set DATABASE_URL explicitly for local backups}"
  : "${STORAGE_DIR:?Set absolute STORAGE_DIR for local backups}"
  [ -d "$STORAGE_DIR" ] || { echo 'Missing storage directory' >&2; exit 1; }
  "${PG_DUMP:-pg_dump}" --no-owner -Fc --dbname="$DATABASE_URL" > "$DEST/db.dump"
  tar -czf "$DEST/storage.tar.gz" -C "$STORAGE_DIR" .
else
  echo 'BACKUP_MODE must be docker or local' >&2; exit 1
fi
(cd "$DEST" && shasum -a 256 db.dump storage.tar.gz > SHA256SUMS)
printf 'created: %s\nmode: %s\n' "$STAMP" "$MODE" > "$DEST/MANIFEST.txt"
cp docker-compose.yml "$DEST/"
cp infrastructure/caddy/Caddyfile "$DEST/"
mkdir -p "$DEST/infrastructure/caddy" "$DEST/infrastructure/docker"
cp infrastructure/caddy/Caddyfile.tunnel "$DEST/infrastructure/caddy/"
cp infrastructure/docker/compose.shared-host.yml infrastructure/docker/compose.tunnel.yml "$DEST/infrastructure/docker/"
git rev-parse HEAD > "$DEST/SOURCE_REVISION.txt"
tar -czf "$BACKUP_DIR/$STAMP.tar.gz.tmp" -C "$DEST" .
mv "$BACKUP_DIR/$STAMP.tar.gz.tmp" "$BACKUP_DIR/$STAMP.tar.gz"
python3 - "$BACKUP_DIR" "$KEEP_BACKUPS" <<'PY'
import pathlib, re, sys
files = sorted((p for p in pathlib.Path(sys.argv[1]).iterdir() if re.fullmatch(r'\d{8}T\d{6}Z.tar.gz', p.name)), reverse=True)
for p in files[int(sys.argv[2]):]: p.unlink()
PY
printf 'Backup saved: %s/%s.tar.gz\n' "$BACKUP_DIR" "$STAMP"
