import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/lib/auth';
import { ensureStoreReady } from '@/lib/store';
import { generatePassword, hashPassword, publicUser } from '@/lib/users';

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

  const masterId = bootstrapAdmin ? bootstrapAdmin.id : null;
  const actorIsMaster = masterId != null && user.id === masterId;
  if (!actorIsMaster && (target.id === masterId || target.role === 'admin')) {
    return NextResponse.json(
      { error: 'マスターまたは他の管理者のパスワードリセットはマスターのみ可能です' },
      { status: 403 }
    );
  }

  const initialPassword = generatePassword();
  await store.updateUser(target.id, { passwordHash: hashPassword(initialPassword) });
  return NextResponse.json({ user: publicUser(target), initialPassword });
}
