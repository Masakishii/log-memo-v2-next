import type { MemoRecord, MemoTable } from './types';

export function csvEscape(value: unknown): string {
  const s = String(value ?? '');
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function tableToCsv(table: MemoTable | null | undefined): string {
  if (!table || !Array.isArray(table.cells)) return '';
  const lines = table.cells.map((row) => (Array.isArray(row) ? row : []).map(csvEscape).join(','));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

export function sanitizeFilename(name: string): string {
  return String(name || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 60);
}

export function tableCsvFilename(memo: Pick<MemoRecord, 'id' | 'title' | 'createdAt'>, table: MemoTable | null | undefined, index = 1): string {
  const d = new Date(memo.createdAt || Date.now());
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const base = sanitizeFilename(memo.title) || `memo${memo.id ?? ''}`;
  const tname = sanitizeFilename(table?.name || '') || `表${index}`;
  return `${ymd}_${base}_${tname}.csv`;
}

export const TABLE_TEMPLATES: Record<string, MemoTable> = {
  inspection: {
    name: '点検チェック',
    cells: [
      ['項目', '確認', '担当', '備考'],
      ['', '□', '', ''],
      ['', '□', '', ''],
      ['', '□', '', ''],
    ],
  },
  quantity: {
    name: '数量表',
    cells: [
      ['品名', '規格', '数量', '単位', '備考'],
      ['', '', '', '', ''],
      ['', '', '', '', ''],
      ['', '', '', '', ''],
    ],
  },
  ky: {
    name: 'KY記録',
    cells: [
      ['作業', '危険予知', '対策', '最重点安全目標'],
      ['', '', '', ''],
      ['', '', '', ''],
    ],
  },
};

export function makeTable(rows: number, cols: number, templateKey: string | null = null): MemoTable {
  if (templateKey && TABLE_TEMPLATES[templateKey]) {
    const t = TABLE_TEMPLATES[templateKey];
    return { name: t.name, cells: t.cells.map((r) => [...r]) };
  }
  const r = Math.max(1, Math.min(50, Number(rows) || 3));
  const c = Math.max(1, Math.min(20, Number(cols) || 3));
  return { name: '表', cells: Array.from({ length: r }, () => Array.from({ length: c }, () => '')) };
}
