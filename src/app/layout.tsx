import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'LogMemo',
  description: 'ジャンル別・多階層スレッド対応メモ＆Discordスレッド投稿・AI整理ハブ',
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body className="bg-white text-gray-800 antialiased">{children}</body>
    </html>
  );
}
