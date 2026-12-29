import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/lib/auth';
import { applyAttachments, sanitizeMemoInput } from '@/lib/attachments';
import { emptyState, ensureStoreReady, memoTags } from '@/lib/store';
import { buildMemoTree } from '@/lib/tree';
import type { MemoRecord } from '@/lib/types';

function toPublicMemo(m: MemoRecord): MemoRecord {
  return { ...m, tags: memoTags(m) };
}

export async function GET(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const { store } = await ensureStoreReady();
  const genre = req.nextUrl.searchParams.get('genre') || 'all';
  const allMemos = (await store.list(user.id)).map(toPublicMemo);
  const tree = buildMemoTree(allMemos, genre);
  const keep = await store.getKeep(user.id);
  const genres = await store.getGenres(user.id);

  return NextResponse.json({ memos: allMemos, tree, keep, genres });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const data = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const input = sanitizeMemoInput(data);
  const hasPhotos =
    Boolean(data.photoDataUrl) ||
    (Array.isArray(data.photoDataUrls) && data.photoDataUrls.length > 0);

  if (!input.title && !input.body && !input.drawing && !input.table && !hasPhotos) {
    return NextResponse.json(
      { error: 'タイトル・本文・写真・豆図・表のいずれかを入力してください' },
      { status: 400 }
    );
  }

  const { store } = await ensureStoreReady();

  // If replying to a parent memo, verify ownership and inherit rootId & default genreId / discordThreadId
  let rootId: number | null = null;
  let inheritedGenreId = input.genreId;
  let inheritedThreadId: string | null = null;

  if (input.parentId != null) {
    const parent = await store.get(input.parentId, user.id);
    if (!parent) {
      return NextResponse.json({ error: '返信先の親メモが見つかりません' }, { status: 404 });
    }
    rootId = parent.rootId ?? parent.id;
    // Inherit parent's genre unless explicitly specified differently
    if (!data.genreId) inheritedGenreId = parent.genreId;
    const root = rootId === parent.id ? parent : await store.get(rootId, user.id);
    inheritedThreadId = parent.discordThreadId || root?.discordThreadId || null;
  }

  let memo = await store.add({
    ...input,
    ownerId: user.id,
    rootId,
    genreId: inheritedGenreId,
    discordThreadId: inheritedThreadId,
    state: { ...emptyState(), savedAt: new Date().toISOString() },
  });

  memo = await applyAttachments(
    store,
    memo,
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

  return NextResponse.json({ memo: toPublicMemo(memo) }, { status: 201 });
}
