import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: '利用規約 | LogMemo',
  description: 'LogMemo および Discord Bot 連携機能の利用規約',
};

export default function TermsPage() {
  return (
    <main className="max-w-2xl mx-auto px-4 py-8 min-h-screen bg-white text-gray-800 space-y-6">
      <header className="border-b border-gray-200 pb-4 flex items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">利用規約</h1>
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
          本利用規約（以下「本規約」）は、LogMemo（以下「本サービス」）および本サービスが提供する
          Discord Bot 連携機能（以下「本Bot」）の利用条件を定めるものです。
        </p>

        <section className="space-y-1.5">
          <h2 className="text-base font-bold text-gray-900">1. 提供機能</h2>
          <p>
            本サービスは、メモ・写真・豆図・表の記録、多階層スレッド管理、AI 整理、およびユーザーが指定した
            Discord チャンネルへの投稿・公開スレッド自動作成機能を提供します。
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-bold text-gray-900">2. 利用条件・禁止事項</h2>
          <p>
            利用者は、Discord の利用規約およびコミュニティガイドラインを遵守し、以下の行為を行わないものとします。
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>法令または公序良俗に反する情報の投稿・保存</li>
            <li>第三者の権利・プライバシーを侵害する行為</li>
            <li>本サービス、本Bot、または Discord API に対する過度な負荷や不正アクセス</li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-bold text-gray-900">3. アカウント管理</h2>
          <p>
            一般アカウントは最終ログイン日（未ログインの場合は作成日）から90日間利用がない場合、
            関連するメモおよび添付ファイルを含めて自動削除されます。管理者アカウントは自動削除の対象外です。
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-bold text-gray-900">4. 免責事項</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>本サービスおよび本Botは現状有姿で提供され、継続的な稼働や完全性を保証するものではありません。</li>
            <li>
              Discord 側または外部 AI API の仕様変更・障害等によりスレッド作成・投稿・解析が失敗した場合でも、
              運営者は責任を負いません。
            </li>
          </ul>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-bold text-gray-900">5. 規約の変更・終了</h2>
          <p>
            運営者は、必要に応じて本規約の変更または本サービス・本Botの提供を予告なく停止・終了できるものとします。
          </p>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-base font-bold text-gray-900">6. お問い合わせ</h2>
          <p>管理者: Masaki Shiina（masaki@shiina.me）</p>
        </section>
      </div>

      <footer className="pt-4 border-t border-gray-100 flex items-center gap-4 text-xs text-gray-500">
        <Link href="/privacy" className="text-[#537cf4] hover:underline font-bold">
          プライバシーポリシーを見る
        </Link>
        <Link href="/login" className="hover:underline">
          ログイン画面
        </Link>
      </footer>
    </main>
  );
}
