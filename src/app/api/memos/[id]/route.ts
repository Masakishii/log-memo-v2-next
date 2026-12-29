import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/lib/auth';
import { applyAttachments, sanitizeMemoInput } from '@/lib/attachments';
import { ensureStoreReady, memoTags } from '@/lib/store';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { id } = await context.params;
  const { store } = await ensureStoreReady();
  const memo = await store.get(Number(id), user.id);
  if (!memo) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json({ memo: { ...memo, tags: memoTags(memo) } });
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { id } = await context.params;
  const memoId = Number(id);
  const { store } = await ensureStoreReady();
  const cur = await store.get(memoId, user.id);
  if (!cur) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const data = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const input = sanitizeMemoInput({ ...cur, ...data, parentId: cur.parentId });
  const patch: Record<string, unknown> = { ...input };
  if (data.aiResult && typeof data.aiResult === 'object') {
    patch.aiResult = data.aiResult;
  }
  if (data.state && typeof data.state === 'object') {
    patch.state = { ...cur.state, ...(data.state as Record<string, unknown>) };
  }
  let updated = await store.update(memoId, patch, user.id);
  if (!updated) return NextResponse.json({ error: 'not found' }, { status: 404 });

  updated = await applyAttachments(
    store,
    updated,
    {
      photoDataUrl: typeof data.photoDataUrl === 'string' ? data.photoDataUrl : null,
      photoDataUrls: Array.isArray(data.photoDataUrls)
        ? (data.photoDataUrls as string[])
        : undefined,
      editedPngDataUrl: typeof data.editedPngDataUrl === 'string' ? data.editedPngDataUrl : null,
      drawingPngDataUrl:
        typeof data.drawingPngDataUrl === 'string' ? data.drawingPngDataUrl : null,
    },
    user.id
  );
  return NextResponse.json({ memo: { ...updated, tags: memoTags(updated) } });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const { id } = await context.params;
  const memoId = Number(id);
  const { store } = await ensureStoreReady();
  const ok = await store.remove(memoId, user.id);
  if (!ok) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json({ deleted: memoId });
}
