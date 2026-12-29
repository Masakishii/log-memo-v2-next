'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const registered = params.get('registered') === '1';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'ログインできませんでした。');
        return;
      }
      router.push('/');
      router.refresh();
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
          <h1 className="text-2xl font-bold text-gray-900">LogMemo</h1>
          <p className="text-xs text-gray-500 mt-1">
            アカウントでログイン（メモ・ジャンル・スレッドはユーザーごとに分離保存）
          </p>
        </div>

        {registered && (
          <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
            ✅ 登録が完了しました。ログインしてください。
          </div>
        )}

        {error && (
          <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
            ⚠️ {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">ユーザー名</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#537cf4]/40 focus:border-[#537cf4]"
              placeholder="admin"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">パスワード</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              className="w-full px-3 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#537cf4]/40 focus:border-[#537cf4]"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-[#537cf4] hover:bg-[#436ce0] text-white font-bold text-sm transition disabled:opacity-50"
          >
            {loading ? 'ログイン中...' : 'ログイン'}
          </button>
        </form>

        <div className="pt-2 border-t border-gray-100 text-center space-y-2">
          <div>
            <Link href="/register" className="text-xs font-bold text-[#537cf4] hover:underline">
              アカウントをお持ちでない方（新規登録）
            </Link>
          </div>
          <div className="flex items-center justify-center gap-3 text-[11px] text-gray-400">
            <Link href="/terms" className="hover:text-gray-600 hover:underline">
              利用規約
            </Link>
            <span>・</span>
            <Link href="/privacy" className="hover:text-gray-600 hover:underline">
              プライバシーポリシー
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
      <LoginForm />
    </Suspense>
  );
}
