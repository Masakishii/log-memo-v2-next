import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/lib/auth';
import { ensureStoreReady } from '@/lib/store';
import type { Genre } from '@/lib/types';

export async function GET(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { store } = await ensureStoreReady();
  const genres = await store.getGenres(user.id);
  return NextResponse.json({ genres });
}

export async function PUT(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (!Array.isArray(body.genres)) {
    return NextResponse.json({ error: 'genres array required' }, { status: 400 });
  }
  const { store } = await ensureStoreReady();
  const genres = await store.setGenres(user.id, body.genres as Genre[]);
  return NextResponse.json({ genres });
}
