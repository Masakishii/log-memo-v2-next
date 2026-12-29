import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/lib/auth';
import { ensureStoreReady } from '@/lib/store';
import { publicUser } from '@/lib/users';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (user.role !== 'admin') return NextResponse.json({ error: 'admin only' }, { status: 403 });

  const { id } = await context.params;
  const targetId = Number(id);
  const { store, bootstrapAdmin } = await ensureStoreReady();
  const target = await store.getUserById(targetId);
  if (!target) return NextResponse.json({ error: 'user not found' }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  if (target.id === user.id && body.disabled) {
    return NextResponse.json({ error: '自分自身は無効化できません' }, { status: 400 });
  }
  const masterId = bootstrapAdmin ? bootstrapAdmin.id : null;
  if (masterId != null && target.id === masterId) {
    return NextResponse.json({ error: 'マスターアカウントは無効化できません' }, { status: 403 });
  }
  if (target.role === 'admin' && (masterId == null || user.id !== masterId)) {
    return NextResponse.json({ error: '他の管理者アカウントの無効化はマスターのみ可能です' }, { status: 403 });
  }
  const updated = await store.updateUser(target.id, { disabled: Boolean(body.disabled) });
  return NextResponse.json({ user: publicUser(updated) });
}
