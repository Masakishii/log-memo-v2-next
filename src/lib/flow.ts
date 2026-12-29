import { tableToCsv, tableCsvFilename } from './csv';
import { formatAiPost } from './ai';
import type {
  AiResult,
  DiscordChannelMode,
  MemoAttachment,
  MemoRecord,
} from './types';

export const STEPS = ['discordOriginal', 'ai', 'discordAi'] as const;
export type FlowStep = (typeof STEPS)[number];

export const STEP_AT: Record<FlowStep, 'discordOriginalAt' | 'aiAt' | 'discordAiAt'> = {
  discordOriginal: 'discordOriginalAt',
  ai: 'aiAt',
  discordAi: 'discordAiAt',
};

export interface DiscordFile {
  name: string;
  data: Buffer;
  type?: string;
}

export interface DiscordPostResult {
  messageId: string | null;
  channelId: string | null;
  threadId: string | null;
  threadError?: string | null;
}

/**
 * Create a Discord public thread using a Bot Token via Webhook metadata (channel_id).
 * If messageId is provided, attaches the thread to that existing message; otherwise creates
 * a standalone PUBLIC_THREAD (type: 11) in the webhook's channel.
 */
export async function createDiscordThreadWithBot(
  webhookUrl: string,
  botToken: string,
  threadName: string,
  messageId?: string | null,
  fetchFn: typeof fetch = fetch
): Promise<{ threadId: string | null; error: string | null }> {
  if (!webhookUrl || !botToken.trim()) {
    return { threadId: null, error: 'Bot Token が未設定です' };
  }
  try {
    const whRes = await fetchFn(webhookUrl, {
      method: 'GET',
      headers: { 'User-Agent': 'log-memo-v2-next/2.1' },
    });
    if (!whRes.ok) {
      return { threadId: null, error: `Webhook情報取得失敗 (${whRes.status})` };
    }
    const whData = (await whRes.json().catch(() => ({}))) as { channel_id?: string };
    const channelId = whData.channel_id ? String(whData.channel_id) : null;
    if (!channelId) {
      return { threadId: null, error: 'Webhookからchannel_idを取得できませんでした' };
    }

    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bot ${botToken.trim()}`,
      'User-Agent': 'log-memo-v2-next/2.1',
    };
    const safeName = threadName.slice(0, 100) || 'メモスレッド';

    // 1) Try attaching to existing message if messageId is available
    if (messageId) {
      const mRes = await fetchFn(
        `https://discord.com/api/v10/channels/${channelId}/messages/${messageId}/threads`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ name: safeName, auto_archive_duration: 10080 }),
        }
      );
      if (mRes.ok) {
        const tData = (await mRes.json().catch(() => ({}))) as { id?: string };
        if (tData.id) return { threadId: String(tData.id), error: null };
      }
    }

    // 2) Fallback: create a standalone public thread (type: 11) in the channel
    const cRes = await fetchFn(`https://discord.com/api/v10/channels/${channelId}/threads`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: safeName,
        type: 11, // GUILD_PUBLIC_THREAD
        auto_archive_duration: 10080,
      }),
    });
    if (cRes.ok) {
      const tData = (await cRes.json().catch(() => ({}))) as { id?: string };
      if (tData.id) return { threadId: String(tData.id), error: null };
    }
    const errText = (await cRes.text().catch(() => '')).slice(0, 160);
    return {
      threadId: null,
      error: `Botスレッド作成失敗 (${cRes.status})${errText ? ': ' + errText : ''}`,
    };
  } catch (e) {
    return { threadId: null, error: `Botスレッド作成例外: ${String((e as Error)?.message || e)}` };
  }
}

export function buildDiscordThreadName(memo: MemoRecord, genreLabel?: string): string {
  const prefix = genreLabel ? `[${genreLabel}] ` : '';
  const raw = (memo.title || memo.body || `メモ#${memo.id}`)
    .split('\n')[0]
    .replace(/[#*`]/g, '')
    .trim();
  const base = raw || `メモ#${memo.id}`;
  return `${prefix}${base}`.slice(0, 95);
}

export function formatOriginalPost(
  memo: MemoRecord,
  options?: { genreLabel?: string; breadcrumb?: string }
): string {
  const lines: string[] = [];
  const genreTag = options?.genreLabel ? `[${options.genreLabel}] ` : '';
  if (options?.breadcrumb) {
    lines.push(options.breadcrumb);
  }
  const heading = memo.title || `メモ#${memo.id}`;
  const icon = memo.parentId != null ? '🧵' : '📝';
  lines.push(`${icon} **${genreTag}${heading}**`);
  if (memo.body) lines.push(memo.body);
  lines.push(
    `\`${new Date(memo.createdAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })}\``
  );
  return lines.join('\n').slice(0, 1900);
}

function appendQuery(baseUrl: string, params: Record<string, string>): string {
  const u = new URL(baseUrl);
  for (const [k, v] of Object.entries(params)) {
    if (v) u.searchParams.set(k, v);
  }
  return u.toString();
}

/**
 * Post a message (with optional files) to a Discord Webhook.
 */
export async function postToDiscord(
  webhookUrl: string,
  content: string,
  files: DiscordFile[] = [],
  options: {
    threadId?: string | null;
    threadName?: string | null;
    channelMode?: DiscordChannelMode;
    botToken?: string;
    autoCreateThread?: boolean;
  } = {},
  fetchFn: typeof fetch = fetch
): Promise<DiscordPostResult> {
  if (!webhookUrl) throw new Error('Discord Webhookが未設定です');

  const sendOnce = async (payloadObj: Record<string, unknown>, targetThreadId?: string | null) => {
    const query: Record<string, string> = { wait: 'true' };
    if (targetThreadId) query.thread_id = targetThreadId;
    const url = appendQuery(webhookUrl, query);

    if (!files.length) {
      return fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'log-memo-v2-next/2.1' },
        body: JSON.stringify(payloadObj),
      });
    }

    const form = new FormData();
    form.append('payload_json', JSON.stringify(payloadObj));
    files.forEach((f, i) => {
      form.append(
        `files[${i}]`,
        new Blob([new Uint8Array(f.data)], { type: f.type || 'application/octet-stream' }),
        f.name
      );
    });
    return fetchFn(url, {
      method: 'POST',
      headers: { 'User-Agent': 'log-memo-v2-next/2.1' },
      body: form,
    });
  };

  const mode: DiscordChannelMode = options.channelMode || 'auto';
  const existingThreadId = options.threadId || null;
  const wantNewForumThread =
    !existingThreadId &&
    Boolean(options.autoCreateThread) &&
    Boolean(options.threadName) &&
    (mode === 'forum' || mode === 'auto');

  let res: Response;
  let createdForumThread = false;

  if (wantNewForumThread) {
    res = await sendOnce({ content, thread_name: options.threadName }, null);
    if (res.ok) {
      createdForumThread = true;
    } else if (mode === 'auto' && (res.status === 400 || res.status === 404)) {
      res = await sendOnce({ content }, null);
    }
  } else {
    res = await sendOnce({ content }, existingThreadId);
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(`Discord投稿エラー (${res.status})${errBody ? ': ' + errBody.slice(0, 120) : ''}`);
  }

  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    channel_id?: string;
  };
  const messageId = data.id ? String(data.id) : null;
  const channelId = data.channel_id ? String(data.channel_id) : null;

  let resolvedThreadId: string | null = existingThreadId || null;
  let threadError: string | null = null;

  if (createdForumThread && channelId) {
    resolvedThreadId = channelId;
  } else if (
    !resolvedThreadId &&
    options.autoCreateThread &&
    options.botToken &&
    channelId &&
    messageId &&
    options.threadName
  ) {
    try {
      const tRes = await fetchFn(
        `https://discord.com/api/v10/channels/${channelId}/messages/${messageId}/threads`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bot ${options.botToken.trim()}`,
            'User-Agent': 'log-memo-v2-next/2.1',
          },
          body: JSON.stringify({
            name: options.threadName.slice(0, 100),
            auto_archive_duration: 10080,
          }),
        }
      );
      if (tRes.ok) {
        const tData = (await tRes.json().catch(() => ({}))) as { id?: string };
        if (tData.id) resolvedThreadId = String(tData.id);
      } else {
        const errText = (await tRes.text().catch(() => '')).slice(0, 160);
        threadError = `Botスレッド作成失敗 (${tRes.status})${errText ? ': ' + errText : ''}`;
      }
    } catch (e) {
      threadError = `Botスレッド作成例外: ${String((e as Error)?.message || e)}`;
    }
  }

  return { messageId, channelId, threadId: resolvedThreadId, threadError };
}

function recordFailure(memo: MemoRecord, step: FlowStep, err: unknown) {
  memo.state.failures = (memo.state.failures || []).filter((f) => f.step !== step);
  memo.state.failures.push({
    step,
    reason: String((err as Error)?.message || err).slice(0, 300),
    at: new Date().toISOString(),
  });
}

function clearFailure(memo: MemoRecord, step: FlowStep) {
  memo.state.failures = (memo.state.failures || []).filter((f) => f.step !== step);
}

export interface RunFlowOptions {
  webhookUrl?: string;
  discordChannelMode?: DiscordChannelMode;
  discordBotToken?: string;
  discordAutoThread?: boolean;
  existingThreadId?: string | null;
  genreLabel?: string;
  breadcrumb?: string;
  parentContext?: string;
  aiProvider?: string;
  aiKey?: string;
  sendPhotoToAi?: boolean;
  attachJson?: boolean;
  onlyStep?: FlowStep | null;
  skipDiscord?: boolean;
  skipAi?: boolean;
  readFile?: (att: MemoAttachment) => Promise<Buffer | null>;
}

export interface RunFlowDeps {
  postDiscord?: (
    webhookUrl: string,
    content: string,
    files: DiscordFile[],
    options: {
      threadId?: string | null;
      threadName?: string | null;
      channelMode?: DiscordChannelMode;
      botToken?: string;
      autoCreateThread?: boolean;
    }
  ) => Promise<DiscordPostResult>;
  organize?: (args: {
    provider: string;
    apiKey: string;
    memo: MemoRecord;
    photoBase64?: string | null;
    parentContext?: string;
  }) => Promise<AiResult>;
  save?: (memo: MemoRecord) => Promise<void>;
}

export async function runFlow(
  memo: MemoRecord,
  opts: RunFlowOptions = {},
  deps: RunFlowDeps = {}
): Promise<MemoRecord> {
  const postDiscord =
    deps.postDiscord ||
    ((url, content, files, dOpts) => postToDiscord(url, content, files, dOpts));
  const organize = deps.organize;
  const save = deps.save || (async () => {});
  const only = opts.onlyStep || null;
  const want = (step: FlowStep) => !only || only === step;
  const done = (step: FlowStep) => Boolean(memo.state[STEP_AT[step]]);

  let activeThreadId = memo.discordThreadId || opts.existingThreadId || null;
  const isReply = memo.parentId != null;
  const shouldCreateThread =
    !isReply && !activeThreadId && opts.discordAutoThread !== false;

  // 1) Original memo -> Discord (creating thread for root memo, or posting into thread for replies)
  if (!opts.skipDiscord && want('discordOriginal') && !done('discordOriginal')) {
    if (!opts.webhookUrl) {
      recordFailure(memo, 'discordOriginal', new Error('Discord Webhookが未設定です'));
      await save(memo);
      return memo;
    }
    try {
      const files: DiscordFile[] = [];
      if (opts.readFile) {
        for (const att of memo.attachments || []) {
          if (att.kind === 'photo' || att.kind === 'edited' || att.kind === 'drawing') {
            const data = await opts.readFile(att);
            if (data) files.push({ name: att.name, data, type: att.type || 'image/png' });
          }
        }
      }
      if (memo.table) {
        files.push({
          name: tableCsvFilename(memo, memo.table, 1),
          data: Buffer.from(tableToCsv(memo.table), 'utf8'),
          type: 'text/csv',
        });
      }
      if (opts.attachJson && memo.drawing) {
        files.push({
          name: `memo${memo.id}_drawing.json`,
          data: Buffer.from(JSON.stringify(memo.drawing, null, 2), 'utf8'),
          type: 'application/json',
        });
      }

      const result = await postDiscord(
        opts.webhookUrl,
        formatOriginalPost(memo, {
          genreLabel: opts.genreLabel,
          breadcrumb: opts.breadcrumb,
        }),
        files,
        {
          threadId: activeThreadId,
          threadName: shouldCreateThread
            ? buildDiscordThreadName(memo, opts.genreLabel)
            : null,
          channelMode: opts.discordChannelMode || 'auto',
          botToken: opts.discordBotToken || '',
          autoCreateThread: shouldCreateThread,
        }
      );

      if (result?.messageId) memo.discordMessageId = result.messageId;
      if (result?.threadId) {
        memo.discordThreadId = result.threadId;
        activeThreadId = result.threadId;
        memo.state.failures = (memo.state.failures || []).filter((f) => f.step !== 'discordThread');
      } else if (result?.threadError) {
        memo.state.failures = (memo.state.failures || []).filter((f) => f.step !== 'discordThread');
        memo.state.failures.push({
          step: 'discordThread',
          reason: result.threadError.slice(0, 300),
          at: new Date().toISOString(),
        });
      }
      memo.state.discordOriginalAt = new Date().toISOString();
      clearFailure(memo, 'discordOriginal');
    } catch (e) {
      recordFailure(memo, 'discordOriginal', e);
      await save(memo);
      return memo;
    }
    await save(memo);
  }

  // 2) AI organization (skip cleanly if no API key or skipAi)
  if (!opts.skipAi && want('ai') && !done('ai')) {
    if (!opts.aiKey) {
      memo.state.aiSkipped = 'AI未登録で省略';
      await save(memo);
    } else {
      try {
        if (!organize) throw new Error('AI整理が未設定です');
        let photoBase64: string | null = null;
        if (opts.sendPhotoToAi && opts.readFile) {
          const att =
            (memo.attachments || []).find((a) => a.kind === 'edited') ||
            (memo.attachments || []).find((a) => a.kind === 'photo');
          if (att) {
            const d = await opts.readFile(att);
            if (d) photoBase64 = d.toString('base64');
          }
        }
        memo.aiResult = await organize({
          provider: opts.aiProvider || 'gemini',
          apiKey: opts.aiKey,
          memo,
          photoBase64,
          parentContext: opts.parentContext,
        });
        memo.state.aiAt = new Date().toISOString();
        memo.state.aiSkipped = null;
        clearFailure(memo, 'ai');
      } catch (e) {
        recordFailure(memo, 'ai', e);
        await save(memo);
        return memo;
      }
      await save(memo);
    }
  }

  // 3) AI result -> Discord (inside the same thread if available!)
  if (!opts.skipDiscord && !opts.skipAi && want('discordAi') && !done('discordAi')) {
    if (!memo.aiResult) {
      if (!memo.state.aiSkipped) memo.state.aiSkipped = 'AI整理がないため省略';
      await save(memo);
      return memo;
    }
    if (!opts.webhookUrl) {
      recordFailure(memo, 'discordAi', new Error('Discord Webhookが未設定です'));
      await save(memo);
      return memo;
    }
    try {
      await postDiscord(
        opts.webhookUrl,
        formatAiPost(memo, opts.breadcrumb),
        [],
        {
          threadId: activeThreadId,
          channelMode: opts.discordChannelMode || 'auto',
          autoCreateThread: false,
        }
      );
      memo.state.discordAiAt = new Date().toISOString();
      clearFailure(memo, 'discordAi');
    } catch (e) {
      recordFailure(memo, 'discordAi', e);
      await save(memo);
      return memo;
    }
    await save(memo);
  }

  return memo;
}
