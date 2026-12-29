# LogMemo v2 Next.js 版 設計仕様書 (`log-memo-v2-next`)

## 1. コンセプトと統合方針
- **UI ベース**: `Masakishii/memo-app` のシンプルで軽快な Tailwind CSS カード型 UI（ヘッダーのジャンル切替、丸角コンポーザー、音声入力、写真プレビュー、ライトボックス、ダークヘッダー設定モーダル、進捗トラッカー）を採用。
- **バックエンド・エディタ基盤**: `Masakishii/log-memo-v2` のユーザー別ログイン・PostgreSQL ストア・90日未使用自動削除・Gemini AI 整理・フル機能キャンバスエディタ（吹き出し30種・スタンプ130点・複数選択・表編集）を Next.js（App Router + TypeScript）へ統合。
- **工番システム等との切り離し**: 工番システム（`ky-nippo-app`）、Supabase、Cloudflare 同期、Todoist、付箋ボードへの外部依存を完全に切り離し、自社 VPS 単体で完結する構成とした。

## 2. ジャンル切替機能
- 初期ジャンル:
  - `🌐 統合`（`all`）：全ジャンルのメモ・スレッドを横断表示
  - `🏠 プライベート`（`private`）
  - `💼 ワーク1`（`work1`）
  - `🛠️ ワーク2`（`work2`）
- ユーザーごとに「⚙️ 設定 → 🗂️ ジャンル」から **追加（例：ワーク3、アイデア等）・アイコン変更・色変更・名前変更・非表示（アーカイブ）** が可能（`settings_v2` に `genres:<userId>` として保存）。

## 3. メモ本体の多階層・分岐スレッド機能
- 各メモは `parent_id`（直親ID）と `root_id`（スレッド最上位ID）を持つ。
- **無制限の深さ（親 → 子 → 孫 → ひ孫…）** と **同一ノードからの複数分岐（ブランチ）** に対応。
- UI 表示:
  - 階層ごとに色分けされた左縦ガイドライン（青 → 緑 → 橙 → 紫 → 赤）＋インデントでツリー構造を可視化。
  - 同一親に複数の子がある場合は `L1 🌿分岐1/2` のようにブランチ番号を表示。
  - どのメモからも直下にインライン返信コンポーザー（テキスト・音声・写真・豆図・表対応）を開いて返信・分岐を作成可能。
  - スレッドの折りたたみ／展開、および特定ブランチの「🔍 集中表示」に対応。
- 保持件数（20〜50件）の自動間引きは **ルートメモ単位** でカウントし、返信が増えても進行中スレッドの親が先に消えないように保護。

## 4. Discord スレッド投稿機能
- **ブラウザ保存のみ**: Discord Webhook URL および任意の Bot Token・AI API キーはブラウザ（`localStorage`）のみに保存し、サーバー DB・`.env` には一切保存しない。
- **2つのスレッド方式を自動対応**:
  1. **フォーラムチャンネル Webhook（推奨・Bot 不要）**: 親メモ投稿時に `thread_name` 付きで `POST ?wait=true` を送信し、返却された `channel_id` を `discord_thread_id` として保存。子・孫メモや AI 整理結果は `?wait=true&thread_id=<discord_thread_id>` へ投稿。
  2. **通常テキストチャンネル Webhook ＋ 任意 Bot Token**: 親メモ投稿後に `POST /api/v10/channels/{channelId}/messages/{messageId}/threads` で公開スレッドを作成し `discord_thread_id` を保存。Bot Token 未設定時はエラーにせず同一チャンネルへ階層パンくず（`↳ 親#12(...) › L1#15(...)`）付きでフォールバック投稿。

## 5. データベース互換性（PostgreSQL `log_memo_v2`）
既存の `log-memo-v2` の `users_v2` / `memos_v2` / `settings_v2` テーブルに対して、`ALTER TABLE ... ADD COLUMN IF NOT EXISTS` で以下を自動追加する後方互換設計:
- `memos_v2.parent_id BIGINT`
- `memos_v2.root_id BIGINT`
- `memos_v2.genre_id TEXT NOT NULL DEFAULT 'private'`
- `memos_v2.discord_thread_id TEXT`
- `memos_v2.discord_message_id TEXT`
