#!/usr/bin/env bash
# Cadangan harian database PojokDrama. Dipasang di crontab ubuntu (lihat docs/deployment.md).
# Hasil: /opt/pojokdrama/backups/pojokdrama-YYYYmmdd-HHMM.dump (format custom pg_dump), simpan 14 hari.
set -euo pipefail
DIR=/opt/pojokdrama/backups
KEEP_DAYS=14
mkdir -p "$DIR"
URL=$(grep -E '^DATABASE_URL=' /opt/pojokdrama/app/.env | cut -d= -f2- | tr -d '"')
OUT="$DIR/pojokdrama-$(date -u +%Y%m%d-%H%M).dump"
pg_dump --format=custom --no-owner --dbname="$URL" --file="$OUT.tmp"
mv "$OUT.tmp" "$OUT"
chmod 600 "$OUT"
find "$DIR" -name 'pojokdrama-*.dump' -mtime +"$KEEP_DAYS" -delete
echo "$(date -u +%FT%TZ) ok $(du -h "$OUT" | cut -f1) $OUT"
