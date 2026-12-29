import { NextRequest, NextResponse } from 'next/server';
import { ensureStoreReady } from '@/lib/store';
import { publicUser, verifyPassword } from '@/lib/users';
import {
  clearLoginFailures,
  createSessionToken,
  getClientIp,
  isLoginLocked,
  noteLoginFailure,
  SESSION_COOKIE_NAME,
} from '@/lib/auth';

export async function POST(req: NextRequest) {
  const { store } = await ensureStoreReady();
  const body = await req.json().catch(() => ({}));
  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  const ip = getClientIp(req);

  if (isLoginLocked(ip, username)) {
    return NextResponse.json(
      { error: '試行回数が上限に達しました。15分ほど待ってからお試しください。' },
      { status: 429 }
    );
  }

  const user = await store.getUserByName(username);
  if (!user || user.disabled || !verifyPassword(password, user.passwordHash)) {
    noteLoginFailure(ip, username);
    return NextResponse.json({ error: 'ユーザー名またはパスワードが違います。' }, { status: 401 });
  }

  clearLoginFailures(ip, username);
  const updated = await store.updateUser(user.id, {
    lastLoginAt: new Date().toISOString(),
    loginCount: (user.loginCount || 0) + 1,
  });

  const { token, maxAge } = createSessionToken(user.id);
  const res = NextResponse.json({ ok: true, user: publicUser(updated || user) });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.headers.get('x-forwarded-proto') === 'https',
    path: '/',
    maxAge,
  });
  return res;
}
