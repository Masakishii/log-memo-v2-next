import fs from 'node:fs';
import path from 'node:path';
import { ATTACH_DIR, type MemoStore } from './store';
import { normalizeDrawing } from './drawing.mjs';
import type { MemoAttachment, MemoRecord } from './types';

export function saveDataUrl(
  memoId: number,
  kind: MemoAttachment['kind'],
  dataUrl: string,
  suffix = ''
): MemoAttachment | null {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  const mime = m[1];
  const ext = mime.includes('png') ? 'png' : mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'bin';
  const name = `${kind}${suffix}.${ext}`;
  const dir = path.join(ATTACH_DIR, String(memoId));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), Buffer.from(m[2], 'base64'));
  return { name, kind, type: mime };
}

export async function applyAttachments(
  store: MemoStore,
  memo: MemoRecord,
  data: {
    photoDataUrl?: string | null;
    photoDataUrls?: string[];
    editedPngDataUrl?: string | null;
    drawingPngDataUrl?: string | null;
  },
  userId: number
): Promise<MemoRecord> {
  const atts = [...(memo.attachments || [])];
  let changed = false;

  const upsert = (att: MemoAttachment) => {
    const idx = atts.findIndex((a) => a.name === att.name);
    if (idx >= 0) atts[idx] = att;
    else atts.push(att);
    changed = true;
  };

  if (Array.isArray(data.photoDataUrls) && data.photoDataUrls.length > 0) {
    data.photoDataUrls.slice(0, 6).forEach((url, idx) => {
      const att = saveDataUrl(memo.id, 'photo', url, idx === 0 ? '' : `_${idx + 1}`);
      if (att) upsert(att);
    });
  } else if (data.photoDataUrl) {
    const att = saveDataUrl(memo.id, 'photo', data.photoDataUrl);
    if (att) upsert(att);
  }

  if (data.editedPngDataUrl) {
    const att = saveDataUrl(memo.id, 'edited', data.editedPngDataUrl);
    if (att) upsert(att);
  }

  if (data.drawingPngDataUrl) {
    const att = saveDataUrl(memo.id, 'drawing', data.drawingPngDataUrl);
    if (att) upsert(att);
  }

  if (changed) {
    const updated = await store.update(memo.id, { attachments: atts }, userId);
    if (updated) return updated;
  }
  return memo;
}

export function sanitizeMemoInput(data: Record<string, unknown>) {
  const rawTable = data.table as { name?: unknown; cells?: unknown } | null | undefined;
  return {
    title: String(data.title || '').slice(0, 200),
    body: String(data.body ?? '').slice(0, 10000),
    source: String(data.source || 'web').slice(0, 50),
    genreId: String(data.genreId || 'private').trim().slice(0, 40) || 'private',
    parentId: data.parentId != null && data.parentId !== '' ? Number(data.parentId) : null,
    drawing: data.drawing ? normalizeDrawing(data.drawing) : null,
    table:
      rawTable && Array.isArray(rawTable.cells)
        ? {
            name: String(rawTable.name || '表').slice(0, 50),
            cells: rawTable.cells.map((r) =>
              Array.isArray(r) ? r.map((c) => String(c ?? '').slice(0, 500)) : []
            ),
          }
        : null,
  };
}
