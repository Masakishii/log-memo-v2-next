import { NextRequest, NextResponse } from 'next/server';
import { ensureStoreReady } from '@/lib/store';
import { hashPassword, validPassword, validUsername } from '@/lib/users';
import { isSelfRegisterEnabled } from '@/lib/auth';

export async function POST(req: NextRequest) {
  if (!isSelfRegisterEnabled()) {
    return NextResponse.json({ error: '新規登録は現在停止されています。' }, { status: 403 });
  }
  const { store } = await ensureStoreReady();
  const body = await req.json().catch(() => ({}));
  const username = String(body.username || '').trim();
  const password = String(body.password || '');

  if (!validUsername(username)) {
    return NextResponse.json(
      { error: 'ユーザー名は半角英数字・_ . - で3〜32文字にしてください。' },
      { status: 400 }
    );
  }
  if (!validPassword(password)) {
    return NextResponse.json(
      { error: 'パスワードは8文字以上にしてください。' },
      { status: 400 }
    );
  }

  try {
    await store.createUser({ username, passwordHash: hashPassword(password), role: 'user' });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (e: unknown) {
    if ((e as { status?: number })?.status === 409) {
      return NextResponse.json({ error: 'そのユーザー名はすでに使われています。' }, { status: 409 });
    }
    return NextResponse.json({ error: '登録に失敗しました。' }, { status: 500 });
  }
}
