# VPS 公開手順書 (`log-memo-v2-next` / thanksadd.xyz)

本アプリは `thanksadd.xyz` Ubuntu VPS 上の **ポート `3013`**（既存 `log-memo:3010` / `genba-map-photo:3011` / 既存 `log-memo-v2:3012` と衝突しないポート）で PM2 稼働し、Cloudflare Tunnel 経由で公開する構成です。

> 既存の `log-memo-v2`（ポート `3012`）を置き換えたい場合は、`ecosystem.config.cjs` と `package.json` と `.env` の `3013` を `3012` に変更してください。

---

## 1. VPS への配置と依存インストール

手元から `log-memo-v2-next.zip` を VPS の `/home/ubuntu/` へ転送したうえで実行します。

```bash
cd /home/ubuntu
unzip -o log-memo-v2-next.zip -d log-memo-v2-next
cd /home/ubuntu/log-memo-v2-next
npm install
```

## 2. `.env` の作成

### 方法A：既存 `log-memo-v2` の `.env` を引き継ぐ場合（最短）
既存の PostgreSQL（`log_memo_v2`）とユーザーアカウント・メモをそのまま引き継ぐ場合：
```bash
cp /home/ubuntu/log-memo-v2/.env /home/ubuntu/log-memo-v2-next/.env
echo "PORT=3013" >> /home/ubuntu/log-memo-v2-next/.env
chmod 600 /home/ubuntu/log-memo-v2-next/.env
```
※ 初回起動時に `parent_id` / `root_id` / `genre_id` / `discord_thread_id` / `discord_message_id` カラムが自動追加されます（既存データ破壊なし）。

### 方法B：新規セットアップスクリプトを使う場合
```bash
chmod +x setup-vps.sh
./setup-vps.sh
```

## 3. ビルド & PM2 起動

```bash
cd /home/ubuntu/log-memo-v2-next
npm run build
pm2 start ecosystem.config.cjs
pm2 save
```

## 4. ローカル疎通確認

```bash
curl -s http://127.0.0.1:3013/api/health
# 例: {"ok":true,"app":"log-memo-v2-next","version":"log-memo-v2-next-threads-20261229","keep":30}
```

## 5. Cloudflare Tunnel 公開設定

Cloudflare Zero Trust ダッシュボード（`Tunnels` → `genba-chat` → `Public Hostname`）にて以下を追加します。

- **Subdomain**: お好みのサブドメイン（例: `memo-next` や `log-memo` など）
- **Domain**: `thanksadd.xyz`
- **Type**: `HTTP`
- **URL**: `127.0.0.1:3013`

保存後、`https://<サブドメイン>.thanksadd.xyz/login` へアクセスし、管理者（`admin`）または新規登録アカウントでログインしてください。

## 6. Discord スレッド投稿の使い方（おすすめ）
1. Discord サーバーに **フォーラムチャンネル** を1つ作成し、そのチャンネルの **連携サービス → ウェブフック** から Webhook URL を発行。
2. LogMemo の右上 **「⚙️ 設定」→「💬 Discord / AI」** に Webhook URL を貼り付け、チャンネル種別を **「自動判別（推奨）」** または **「フォーラムチャンネル」** にして保存。
3. これで、親メモを保存するたびに Discord に自動でスレッドが立ち、子・孫の返信メモや AI 整理結果もすべて同じ Discord スレッド内に階層パンくず付きで投稿されます。
