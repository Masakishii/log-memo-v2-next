import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/lib/auth';
import { ensureStoreReady } from '@/lib/store';
import { canDeleteUser } from '@/lib/users';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await getAuthUserFromRequest(req);
  if (!actor) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (actor.role !== 'admin') return NextResponse.json({ error: 'admin only' }, { status: 403 });

  const { id } = await context.params;
  const targetId = Number(id);
  const { store, bootstrapAdmin } = await ensureStoreReady();
  const target = await store.getUserById(targetId);
  if (!target) return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 });

  const masterId = bootstrapAdmin ? bootstrapAdmin.id : null;
  if (!canDeleteUser(actor, target, masterId)) {
    const reason =
      target.id === actor.id
        ? '自分自身は削除できません'
        : masterId != null && target.id === masterId
          ? 'マスターアカウントは削除できません'
          : '管理者アカウントの削除はマスターアカウント（admin）のみ実行できます';
    return NextResponse.json({ error: reason }, { status: 403 });
  }

  await store.deleteUser(target.id);
  return NextResponse.json({ deleted: target.id, username: target.username });
}
