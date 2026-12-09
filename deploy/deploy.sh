#!/usr/bin/env bash
# Kirim kode dari komputer lokal ke VPS, build, migrasi, lalu restart.
# Jalankan dari folder web/:  ./deploy/deploy.sh
# Butuh alias SSH "vps" di ~/.ssh/config. Tidak menyentuh .env di server.
set -euo pipefail
HOST=${DEPLOY_HOST:-vps}
DEST=/opt/pojokdrama/app

echo "== periksa lokal"
npm run lint
npm run typecheck
npm test

echo "== kirim kode"
rsync -az --delete \
  --exclude node_modules --exclude .next --exclude .git \
  --exclude '.env' --exclude '.env.*' --exclude tsconfig.tsbuildinfo --exclude storage \
  ./ "$HOST:$DEST/"

echo "== build dan migrasi di server"
ssh "$HOST" bash -lc "'
  set -euo pipefail
  source ~/.nvm/nvm.sh >/dev/null
  cd $DEST
  npm ci --no-audit --no-fund
  npm run db:migrate
  npm run build
  sudo systemctl restart pojokdrama
  sleep 3
  systemctl is-active pojokdrama
  curl -fsS -o /dev/null -w \"lokal %{http_code}\n\" http://127.0.0.1:3100/
'"
echo "== selesai"
