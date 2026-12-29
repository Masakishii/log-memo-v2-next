import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/lib/auth';
import { clampKeep, ensureStoreReady, VERSION } from '@/lib/store';

export async function GET(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { store } = await ensureStoreReady();
  return NextResponse.json({ keep: await store.getKeep(user.id), version: VERSION });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const { store } = await ensureStoreReady();
  const keep = await store.setKeep(clampKeep(body.keep), user.id);
  return NextResponse.json({ keep });
}
