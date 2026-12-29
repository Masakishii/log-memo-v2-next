import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { getAuthUserFromRequest } from '@/lib/auth';
import { ATTACH_DIR, ensureStoreReady, memoTags } from '@/lib/store';
import {
  buildDiscordThreadName,
  createDiscordThreadWithBot,
  runFlow,
  type FlowStep,
} from '@/lib/flow';
import { organizeWithAi } from '@/lib/ai';
import { formatThreadBreadcrumb, getAncestorChain } from '@/lib/tree';
import type { DiscordChannelMode, MemoAttachment } from '@/lib/types';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const memoId = Number(id);
  const { store } = await ensureStoreReady();
  const memo = await store.get(memoId, user.id);
  if (!memo) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const data = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const allMemos = await store.list(user.id);
  const genres = await store.getGenres(user.id);
  const genreObj = genres.find((g) => g.id === memo.genreId);
  const genreLabel = genreObj ? `${genreObj.icon} ${genreObj.name}` : memo.genreId;

  const chain = getAncestorChain(allMemos, memo.id);
  const breadcrumb = formatThreadBreadcrumb(chain);
  const rootMemo = chain[0] || memo;
  const existingThreadId =
    memo.discordThreadId ||
    [...chain].reverse().find((m) => m.discordThreadId)?.discordThreadId ||
    null;
  const parentContext =
    chain.length > 1
      ? chain
          .slice(0, -1)
          .map((m) => `[#${m.id}] ${m.title || ''} ${m.body || ''}`.trim())
          .join(' -> ')
          .slice(0, 600)
      : undefined;

  const readFileFor = (targetId: number) => async (att: MemoAttachment): Promise<Buffer | null> => {
    try {
      return fs.readFileSync(path.join(ATTACH_DIR, String(targetId), att.name));
    } catch {
      return null;
    }
  };
  const readFile = readFileFor(memoId);

  const webhookUrl = String(data.webhookUrl || '');
  const discordChannelMode = String(data.discordChannelMode || 'auto') as DiscordChannelMode;
  const discordBotToken = String(data.discordBotToken || '');
  const discordAutoThread = data.discordAutoThread !== false;
  let resolvedThreadId = existingThreadId;
  let preThreadError: string | null = null;

  // If this is a thread reply and Discord posting is enabled, ensure the root memo has a Discord thread!
  if (
    !data.skipDiscord &&
    (!data.onlyStep || data.onlyStep === 'discordOriginal') &&
    webhookUrl &&
    discordAutoThread &&
    memo.parentId != null &&
    !resolvedThreadId &&
    rootMemo.id !== memo.id
  ) {
    const rootGenreObj = genres.find((g) => g.id === rootMemo.genreId);
    const rootGenreLabel = rootGenreObj ? `${rootGenreObj.icon} ${rootGenreObj.name}` : rootMemo.genreId;

    if (!rootMemo.state?.discordOriginalAt) {
      // Case A: Root memo hasn't been posted yet -> post root memo first to create thread
      const rootUpdated = await runFlow(
        rootMemo,
        {
          webhookUrl,
          discordChannelMode,
          discordBotToken,
          discordAutoThread: true,
          genreLabel: rootGenreLabel,
          onlyStep: 'discordOriginal',
          readFile: readFileFor(rootMemo.id),
        },
        {
          save: async (rm) => {
            await store.update(
              rootMemo.id,
              {
                state: rm.state,
                discordThreadId: rm.discordThreadId,
                discordMessageId: rm.discordMessageId,
              },
              user.id
            );
          },
        }
      );
      if (rootUpdated.discordThreadId) {
        resolvedThreadId = rootUpdated.discordThreadId;
      }
    } else if (discordBotToken.trim()) {
      // Case B: Root memo was already posted earlier (before Bot Token was set) -> create thread now via Bot API
      const tName = buildDiscordThreadName(rootMemo, rootGenreLabel);
      const tRes = await createDiscordThreadWithBot(
        webhookUrl,
        discordBotToken,
        tName,
        rootMemo.discordMessageId
      );
      if (tRes.threadId) {
        resolvedThreadId = tRes.threadId;
        await store.update(rootMemo.id, { discordThreadId: tRes.threadId }, user.id);
      } else if (tRes.error) {
        preThreadError = tRes.error;
      }
    }
  }

  if (preThreadError) {
    memo.state.failures = (memo.state.failures || []).filter((f) => f.step !== 'discordThread');
    memo.state.failures.push({
      step: 'discordThread',
      reason: preThreadError.slice(0, 300),
      at: new Date().toISOString(),
    });
    await store.update(memoId, { state: memo.state }, user.id);
  }

  // NOTE: aiKey, webhookUrl, discordBotToken are used ONLY within this request and never saved or logged.
  const updated = await runFlow(
    memo,
    {
      webhookUrl,
      discordChannelMode,
      discordBotToken,
      discordAutoThread,
      existingThreadId: resolvedThreadId,
      genreLabel,
      breadcrumb,
      parentContext,
      aiProvider: String(data.aiProvider || 'gemini'),
      aiKey: String(data.aiKey || ''),
      sendPhotoToAi: Boolean(data.sendPhotoToAi),
      attachJson: Boolean(data.attachJson),
      onlyStep: (data.onlyStep as FlowStep) || null,
      skipDiscord: Boolean(data.skipDiscord),
      skipAi: Boolean(data.skipAi),
      readFile,
    },
    {
      organize: organizeWithAi,
      save: async (m) => {
        await store.update(
          memoId,
          {
            state: m.state,
            aiResult: m.aiResult,
            discordThreadId: m.discordThreadId,
            discordMessageId: m.discordMessageId,
          },
          user.id
        );
        // Propagate newly created Discord thread ID back to the root memo if root doesn't have one yet
        if (m.discordThreadId && rootMemo.id !== memoId && !rootMemo.discordThreadId) {
          await store.update(rootMemo.id, { discordThreadId: m.discordThreadId }, user.id);
        }
      },
    }
  );

  const fresh = (await store.get(memoId, user.id)) || updated;
  return NextResponse.json({ memo: { ...fresh, tags: memoTags(fresh) } });
}
