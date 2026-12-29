import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/lib/auth';
import { ATTACH_DIR, ensureStoreReady } from '@/lib/store';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ memoId: string; filename: string }> }
) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const { memoId, filename } = await context.params;
  if (!/^\d+$/.test(memoId) || !/^[A-Za-z0-9._-]+$/.test(filename)) {
    return NextResponse.json({ error: 'invalid path' }, { status: 400 });
  }

  const { store } = await ensureStoreReady();
  const memo = await store.get(Number(memoId), user.id);
  if (!memo) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const filePath = path.join(ATTACH_DIR, memoId, filename);
  if (!filePath.startsWith(ATTACH_DIR) || !fs.existsSync(filePath)) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }

  const buf = fs.readFileSync(filePath);
  const contentType = filename.endsWith('.png')
    ? 'image/png'
    : filename.endsWith('.jpg') || filename.endsWith('.jpeg')
      ? 'image/jpeg'
      : 'application/octet-stream';

  return new NextResponse(buf, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
