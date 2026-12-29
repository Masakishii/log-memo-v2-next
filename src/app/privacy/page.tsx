import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'プライバシーポリシー | LogMemo',
  description: 'LogMemo および Discord Bot 連携機能のプライバシーポリシー',
};

export default function PrivacyPage() {
  return (
    <main className="max-w-2xl mx-auto px-4 py-8 min-h-screen bg-white text-gray-800 space-y-6">
      <header className="border-b border-gray-200 pb-4 flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">プライバシーポリシー</h1>
          <p className="text-xs text-gray-500 mt-1">
            LogMemo / Discord Bot 連携機能（最終更新日: 2026年12月29日）
          </p>
        </div>
        <Link
          href="/"
          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700"
        >
          ← LogMemo へ戻る
        </Link>
      </header>

      <div className="space-y-5 text-sm leading-relaxed text-gray-700">
        <p>
          本プライバシーポリシーは、LogMemo（以下「本サービス」）および連携する Discord Bot（以下「本Bot」）
          における利用者情報の取り扱いを定めるものです。
        </p>

        <section className="space-y-1.5">
          <h2 className="text-base font-bold text-gray-900">1. 取得・処理する情報</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>ログイン用のユーザー名および scrypt ハッシュ化済みパスワード（平文パスワードは保存しません）</li>
            <li>利用者が本サービス上に保存したメモ、スレッド、ジャンル設定、添付画像・豆図・表データ</li>
            <li>
              Discord 投稿・スレッド作成を実行した際に一時処理するチャンネル ID、メッセージ ID、スレッド名、
              および利用者のブラウザ設定に保存された Discord Webhook URL / Bot Token / AI API キー
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-bold text-gray-900">2. 秘密情報の保存と第三者提供</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <strong>Discord Webhook URL・Discord Bot Token・AI API キーは利用者のブラウザ内のみ</strong>
              に保存され、本サービスのサーバーデータベース・環境変数・ログには一切保存しません。
            </li>
            <li>本Botは Discord チャンネル内の他メッセージの常時監視・収集を行いません。</li>
            <li>取得した情報を第三者へ販売・提供することはありません（利用者自身が設定した Discord / AI API への送信を除く）。</li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-bold text-gray-900">3. データの分離と削除</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>メモ・スレッド・添付ファイルはユーザーアカウントごとに分離され、他のユーザーからは閲覧できません。</li>
            <li>
              本サービス上のメモやアカウントは、アプリ内の削除操作または管理者操作により削除できます
              （一般アカウントは90日間未使用で自動削除されます）。
            </li>
            <li>Discord 上に投稿済みのメッセージ・スレッドは、Discord サーバー側で直接削除してください。</li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-bold text-gray-900">4. お問い合わせ</h2>
          <p>管理者: Masaki Shiina（masaki@shiina.me）</p>
        </section>
      </div>

      <footer className="pt-4 border-t border-gray-100 flex items-center gap-4 text-xs text-gray-500">
        <Link href="/terms" className="text-[#537cf4] hover:underline font-bold">
          利用規約を見る
        </Link>
        <Link href="/login" className="hover:underline">
          ログイン画面
        </Link>
      </footer>
    </main>
  );
}
