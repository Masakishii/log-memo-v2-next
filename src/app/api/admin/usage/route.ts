import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/lib/auth';
import { ensureStoreReady } from '@/lib/store';
import { canDeleteUser, publicUser, STALE_DAYS, STALE_MS, staleRefTime } from '@/lib/users';

export async function GET(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (user.role !== 'admin') return NextResponse.json({ error: 'admin only' }, { status: 403 });

  const { store, bootstrapAdmin } = await ensureStoreReady();
  const masterId = bootstrapAdmin ? bootstrapAdmin.id : null;
  const actorIsMaster = masterId != null && user.id === masterId;
  const now = Date.now();
  const usage = [];
  for (const u of await store.listUsers()) {
    const memos = await store.list(u.id);
    const lastMemo = memos.reduce((acc, m) => {
      const t = new Date(m.updatedAt || m.createdAt || 0).getTime();
      return Number.isFinite(t) && t > acc ? t : acc;
    }, 0);
    const isMaster = masterId != null && u.id === masterId;
    const isProtected = Boolean(u.role === 'admin' || isMaster);
    usage.push({
      ...publicUser(u),
      memoCount: memos.length,
      attachmentCount: memos.reduce((n, m) => n + (m.attachments?.length || 0), 0),
      lastMemoAt: lastMemo ? new Date(lastMemo).toISOString() : null,
      daysLeft: isProtected
        ? null
        : Math.max(0, Math.ceil((staleRefTime(u) + STALE_MS - now) / 86400000)),
      isProtected,
      isMaster,
      canDelete: canDeleteUser(user, u, masterId),
    });
  }
  return NextResponse.json({ users: usage, staleDays: STALE_DAYS, actorIsMaster });
}
