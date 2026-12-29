import { NextResponse } from 'next/server';
import { ensureStoreReady, VERSION } from '@/lib/store';

export async function GET() {
  try {
    const { store, bootstrapAdmin } = await ensureStoreReady();
    const ok = await store.ping();
    const keep = bootstrapAdmin ? await store.getKeep(bootstrapAdmin.id) : await store.getKeep();
    return NextResponse.json(
      { ok, app: 'log-memo-v2-next', version: VERSION, keep },
      { status: ok ? 200 : 503 }
    );
  } catch {
    return NextResponse.json(
      { ok: false, app: 'log-memo-v2-next', version: VERSION },
      { status: 503 }
    );
  }
}
