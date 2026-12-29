import type { AiResult, MemoRecord } from './types';

export function buildPrompt(memo: MemoRecord, parentContext?: string): string {
  const drawingObjects = Array.isArray((memo.drawing as { objects?: unknown[] } | null)?.objects)
    ? ((memo.drawing as { objects: { type?: string; text?: string }[] }).objects)
        .map((o) => `${o.type || ''}${o.text ? ':' + o.text : ''}`)
        .join(', ')
    : '';

  return [
    '次のメモを整理してください。出力はJSONだけにしてください（コードブロック不可）。',
    '形式: {"summary":"1〜2行の要約","bullets":["箇条書き"],"tags":["作業/場所/危険/資材/人 などのタグ"],"hazards":["危険予知候補（〜して〜する の形。該当なければ空配列）"]}',
    '',
    parentContext ? `スレッド文脈: ${parentContext}` : '',
    `タイトル: ${memo.title || '(なし)'}`,
    `本文: ${memo.body || ''}`,
    memo.table ? `表(${memo.table.name || '表'}): ${JSON.stringify(memo.table.cells)}` : '',
    drawingObjects ? `描画オブジェクト: ${drawingObjects}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function parseAiJson(text: string): AiResult {
  const s = String(text || '')
    .replace(/^```(?:json)?/m, '')
    .replace(/```\s*$/m, '')
    .trim();
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('AI応答をJSONとして読めませんでした');
  const d = JSON.parse(s.slice(start, end + 1));
  return {
    summary: String(d.summary || ''),
    bullets: Array.isArray(d.bullets) ? d.bullets.map(String) : [],
    tags: Array.isArray(d.tags) ? d.tags.map(String) : [],
    hazards: Array.isArray(d.hazards) ? d.hazards.map(String) : [],
  };
}

const GEMINI_MODELS = [
  'gemini-flash-latest',
  'gemini-2.5-flash',
  'gemini-flash-lite-latest',
];

export async function organizeWithAi({
  provider,
  apiKey,
  memo,
  photoBase64 = null,
  parentContext,
  fetchFn = fetch,
}: {
  provider: string;
  apiKey: string;
  memo: MemoRecord;
  photoBase64?: string | null;
  parentContext?: string;
  fetchFn?: typeof fetch;
}): Promise<AiResult> {
  if (!apiKey) throw new Error('AIキーがありません');
  if (provider === 'gemini') {
    const parts: Array<{ text?: string; inline_data?: { mime_type: string; data: string } }> = [
      { text: buildPrompt(memo, parentContext) },
    ];
    if (photoBase64) parts.push({ inline_data: { mime_type: 'image/png', data: photoBase64 } });

    let lastStatus = 0;
    let lastModel = GEMINI_MODELS[0];
    let lastDetail = '';

    for (const model of GEMINI_MODELS) {
      lastModel = model;
      const res = await fetchFn(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey.trim() },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const text =
          data?.candidates?.[0]?.content?.parts
            ?.map((p: { text?: string }) => p.text || '')
            .join('') || '';
        return parseAiJson(text);
      }
      lastStatus = res.status;
      lastDetail = (await res.text().catch(() => '')).slice(0, 140);
      // Fallback to next model on 404 (not found), 429 (rate limit), or 503 (overloaded)
      if (res.status !== 404 && res.status !== 429 && res.status !== 503) {
        break;
      }
    }
    throw new Error(
      `Gemini API エラー (${lastStatus}, ${lastModel})${lastDetail ? ': ' + lastDetail : ''}`
    );
  }
  if (provider === 'openai' || provider === 'claude') {
    throw new Error(
      `${provider === 'openai' ? 'OpenAI' : 'Claude'} は選択肢のみ用意し、実行は未対応です（Geminiで動作）`
    );
  }
  throw new Error(`未知のAIプロバイダです: ${provider}`);
}

export function formatAiPost(memo: MemoRecord, breadcrumb?: string): string {
  const a = memo.aiResult;
  if (!a) return '';
  const prefix = breadcrumb ? `${breadcrumb}\n` : '';
  const lines = [
    `${prefix}🤖 **【AI整理】${memo.title || `メモ#${memo.id}`}**`,
    `要約: ${a.summary}`,
  ];
  if (a.bullets?.length) lines.push('', ...a.bullets.map((b) => `・${b}`));
  if (a.hazards?.length) lines.push('', '⚠️ 危険予知候補:', ...a.hazards.map((h) => `・${h}`));
  if (a.tags?.length) lines.push('', `🔖 タグ: ${a.tags.join(' / ')}`);
  return lines.join('\n').slice(0, 1900);
}
