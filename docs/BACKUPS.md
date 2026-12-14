# Backups and restore

Local and Docker disposable database/media round-trips passed the audit, including
restoration of deliberately corrupted media and database state. See CODEX_AUDIT.md.
Scripts require Bash, Python 3, tar and
shasum; local mode additionally needs PostgreSQL client tools.

Production defaults to `BACKUP_MODE=docker`. `scripts/backup.sh` dumps Postgres
through Compose and archives the worker's actual `/data/storage` volume. It
writes `db.dump`, `storage.tar.gz`, checksums, manifest and nonsecret configuration
inside a timestamped archive. It never copies `.env` values. Default retention
keeps 14 archives; `KEEP_BACKUPS` must be a positive integer.

Local mode is explicit and never selected as a silent Docker fallback:

```bash
BACKUP_MODE=local DATABASE_URL='<disposable database URL>' \
  STORAGE_DIR='<absolute path>/storage' PG_DUMP=pg_dump scripts/backup.sh
```

Back up before restore. `scripts/restore.sh <archive>` validates archive paths,
rejects links/traversal, requires database and storage files with checksums, and
asks for the exact word `RESTORE` (`FORCE=1` is for deliberate unattended use).
`pg_restore` is fail-fast and transactional. Local restore accepts only a
dedicated absolute, resolved directory named `storage`, never root/home/repository
ancestors; stop local writers before restoring. Docker restore stops web/worker/
n8n and replaces contents of the known volume, then restarts them. On failure it
leaves services stopped for investigation. DB and media cannot share an atomic
transaction, so inspect both before resuming traffic after any error.

`BACKUP_DIR`, `DATABASE_URL`, local storage and executable overrides must be
exported explicitly; scripts do not source `.env` as shell code. Compose reads
its own `.env`. Legacy timestamp-wrapper archives are supported if complete and
checksummed. Dumps/media/config snapshots are sensitive and remain gitignored.

After restore: verify web and worker health, article counts, admin login and a
rendered image. Backups are not automatically scheduled in V1. Schedule on the
host and copy archives offsite; no WAL/PITR or offsite service is implemented.

The archive covers PostgreSQL and application media, not n8n_data, caddy_data,
caddy_config or environment secrets. Preserve those separately if needed for
full host recovery. The rehearsal restored quiescent test data; backup does not
provide one atomic snapshot spanning database and filesystem writes.
