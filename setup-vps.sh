#!/usr/bin/env bash
set -euo pipefail

# log-memo-v2-next 初期 .env 生成スクリプト（秘密情報は chmod 600 で保護）
DIR="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="$DIR/.env"

if [ -f "$ENV_FILE" ]; then
  echo ".env は既に存在します: $ENV_FILE"
  echo "上書きする場合は一度削除してから再実行してください。"
  exit 0
fi

gen_secret() {
  node -e "console.log(require('crypto').randomBytes($1).toString('base64url'))"
}

APP_PW="$(gen_secret 12)"
API_KEY="$(gen_secret 24)"
SESS_SECRET="$(gen_secret 32)"

read -rp "PostgreSQL DB名 [log_memo_v2]: " PG_DB
PG_DB="${PG_DB:-log_memo_v2}"
read -rp "PostgreSQL ユーザー名 [log_memo_v2]: " PG_USR
PG_USR="${PG_USR:-log_memo_v2}"
read -rsp "PostgreSQL パスワード（既存DBのパスワード）: " PG_PW
echo ""
read -rp "公開ポート [3013]: " APP_PORT
APP_PORT="${APP_PORT:-3013}"

cat > "$ENV_FILE" <<EOF
STORE=postgres
PGHOST=127.0.0.1
PGPORT=5432
PGDATABASE=${PG_DB}
PGUSER=${PG_USR}
PGPASSWORD=${PG_PW}
APP_USERNAME=admin
APP_PASSWORD=${APP_PW}
LOG_MEMO_V2_API_KEY=${API_KEY}
SESSION_SECRET=${SESS_SECRET}
SESSION_DAYS=30
SELF_REGISTER=1
PORT=${APP_PORT}
EOF

chmod 600 "$ENV_FILE"
echo "$APP_PW" > "$HOME/.log-memo-v2-next-password.txt"
chmod 600 "$HOME/.log-memo-v2-next-password.txt"
echo "$API_KEY" > "$HOME/.log-memo-v2-next-api-key.txt"
chmod 600 "$HOME/.log-memo-v2-next-api-key.txt"

echo "✅ .env を作成しました（権限 600）。"
echo "   初期管理者(admin)パスワード保存先: ~/.log-memo-v2-next-password.txt"
echo "   APIキー保存先: ~/.log-memo-v2-next-api-key.txt"
