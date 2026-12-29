'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

export default function RegisterPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || '登録できませんでした。');
        return;
      }
      router.push('/login?registered=1');
    } catch {
      setError('通信エラーが発生しました。');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">LogMemo 新規登録</h1>
          <p className="text-xs text-gray-500 mt-1">
            ユーザー名とパスワードだけで自分専用のメモ空間を作成できます。
          </p>
        </div>

        {error && (
          <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
            ⚠️ {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              ユーザー名（半角英数字・_ . -、3〜32文字）
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#537cf4]/40 focus:border-[#537cf4]"
              placeholder="masaki"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">
              パスワード（8文字以上）
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              required
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#537cf4]/40 focus:border-[#537cf4]"
              placeholder="8文字以上"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-[#537cf4] hover:bg-[#436ce0] text-white font-bold text-sm transition disabled:opacity-50"
          >
            {loading ? '登録中...' : 'アカウントを作成'}
          </button>
        </form>

        <p className="text-[11px] text-gray-400 leading-relaxed">
          ※ 一般アカウントは最終ログイン（未ログインの場合は作成日）から90日間利用がない場合、メモ・添付ファイルごと自動削除されます。
        </p>

        <div className="pt-2 border-t border-gray-100 text-center">
          <Link href="/login" className="text-xs font-bold text-gray-600 hover:text-gray-900">
            ← ログイン画面に戻る
          </Link>
        </div>
      </div>
    </div>
  );
}
