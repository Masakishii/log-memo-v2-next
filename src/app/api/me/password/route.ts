import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/lib/auth';
import { ensureStoreReady } from '@/lib/store';
import { hashPassword, validPassword, verifyPassword } from '@/lib/users';

export async function POST(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  if (!verifyPassword(String(body.currentPassword || ''), user.passwordHash)) {
    return NextResponse.json({ error: '現在のパスワードが違います' }, { status: 401 });
  }
  if (!validPassword(String(body.newPassword || ''))) {
    return NextResponse.json(
      { error: '新しいパスワードは8文字以上にしてください' },
      { status: 400 }
    );
  }
  const { store } = await ensureStoreReady();
  await store.updateUser(user.id, { passwordHash: hashPassword(String(body.newPassword)) });
  return NextResponse.json({ ok: true });
}
