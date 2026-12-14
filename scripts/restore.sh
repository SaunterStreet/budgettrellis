#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
ARCHIVE="${1:?Usage: restore.sh archive.tar.gz}"
MODE="${BACKUP_MODE:-docker}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
python3 scripts/check-backup.py "$ARCHIVE" "$WORK"
# Also accept legacy archives with a timestamp wrapper.
INNER="$WORK"
if [ ! -f "$INNER/db.dump" ]; then
  legacy_dir="$(find "$WORK" -mindepth 1 -maxdepth 1 -type d)"
  [ -n "$legacy_dir" ] && [ -d "$legacy_dir" ] || { echo 'Invalid backup layout' >&2; exit 1; }
  INNER="$legacy_dir"
fi
[ -f "$INNER/SHA256SUMS" ] && [ -f "$INNER/storage.tar.gz" ] || { echo 'Complete checksummed backup required' >&2; exit 1; }
(cd "$INNER" && shasum -a 256 --check SHA256SUMS)
mkdir "$WORK/media"
python3 scripts/check-backup.py "$INNER/storage.tar.gz" "$WORK/media"
MEDIA="$WORK/media"
if [ "$INNER" != "$WORK" ]; then
  legacy_media="$(find "$MEDIA" -mindepth 1 -maxdepth 1 -type d)"
  [ -n "$legacy_media" ] && [ -d "$legacy_media" ] || { echo 'Invalid legacy media layout' >&2; exit 1; }
  MEDIA="$legacy_media"
fi
if [ "$MODE" = local ]; then
  : "${DATABASE_URL:?Set DATABASE_URL explicitly}"
  : "${STORAGE_DIR:?Set absolute STORAGE_DIR}"
  python3 - "$STORAGE_DIR" <<'PY'
import pathlib, sys
p=pathlib.Path(sys.argv[1])
if not p.is_absolute() or p.is_symlink() or p.name != 'storage' or p.resolve() != p or len(p.parts) < 4 or p == pathlib.Path.home() or p in pathlib.Path.cwd().parents:
    raise SystemExit('Unsafe STORAGE_DIR: use an absolute, dedicated directory named storage')
PY
elif [ "$MODE" != docker ]; then
  echo 'BACKUP_MODE must be docker or local' >&2; exit 1
fi
if [ "${FORCE:-}" != 1 ]; then
  read -r -p 'This replaces database and storage. Type RESTORE: ' confirm
  [ "$confirm" = RESTORE ] || exit 1
fi
if [ "$MODE" = docker ]; then
  # Stop writers and readers throughout restore; errors leave them stopped.
  docker compose stop web worker n8n
  docker compose exec -T postgres pg_restore --exit-on-error --single-transaction --clean --if-exists --no-owner -U budgettrellis -d budgettrellis < "$INNER/db.dump"
  docker compose run --rm --no-deps -T worker node -e 'const fs=require("fs"); for (const x of fs.readdirSync("/data/storage")) fs.rmSync("/data/storage/"+x,{recursive:true,force:true});'
  tar -czf - -C "$MEDIA" . | docker compose run --rm --no-deps -T worker tar -xzf - -C /data/storage
  docker compose up -d web worker n8n
else
  "${PG_RESTORE:-pg_restore}" --exit-on-error --single-transaction --no-owner --clean --if-exists --dbname="$DATABASE_URL" "$INNER/db.dump"
  mkdir -p "$STORAGE_DIR"
  # Delete only children after path validation; never remove the target itself.
  python3 - "$STORAGE_DIR" <<'PY'
import pathlib, shutil, sys
for p in pathlib.Path(sys.argv[1]).iterdir():
    if p.is_dir() and not p.is_symlink(): shutil.rmtree(p)
    else: p.unlink()
PY
  tar -cf - -C "$MEDIA" . | tar -xf - -C "$STORAGE_DIR"
fi
printf 'Restore complete; verify health and media before resuming work.\n'
