import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/lib/auth';
import { ensureStoreReady } from '@/lib/store';
import { generatePassword, hashPassword, publicUser, validUsername } from '@/lib/users';

export async function GET(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (user.role !== 'admin') return NextResponse.json({ error: 'admin only' }, { status: 403 });
  const { store } = await ensureStoreReady();
  const users = (await store.listUsers()).map(publicUser);
  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (user.role !== 'admin') return NextResponse.json({ error: 'admin only' }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const username = String(body.username || '').trim();
  if (!validUsername(username)) {
    return NextResponse.json(
      { error: 'ユーザー名は半角英数字・_ . - で3〜32文字にしてください' },
      { status: 400 }
    );
  }
  const initialPassword = generatePassword();
  const { store } = await ensureStoreReady();
  try {
    const created = await store.createUser({
      username,
      passwordHash: hashPassword(initialPassword),
      role: body.role === 'admin' ? 'admin' : 'user',
    });
    return NextResponse.json({ user: publicUser(created), initialPassword }, { status: 201 });
  } catch (e: unknown) {
    if ((e as { status?: number })?.status === 409) {
      return NextResponse.json({ error: 'そのユーザー名は使われています' }, { status: 409 });
    }
    return NextResponse.json({ error: '追加に失敗しました' }, { status: 500 });
  }
}
