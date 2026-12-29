'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import MemoComposer, { type ComposerDraftPayload } from '@/components/MemoComposer';
import ThreadTree from '@/components/ThreadTree';
import MamezuEditorModal from '@/components/MamezuEditorModal';
import SettingsModal from '@/components/SettingsModal';
import { organizeWithAi } from '@/lib/ai';
import {
  ALL_GENRE_ID,
  DEFAULT_GENRES,
  type BrowserSettings,
  type Genre,
  type MemoTreeNode,
  type PublicUser,
} from '@/lib/types';

const STORAGE_KEY_BROWSER = 'log_memo_v2_next_browser_settings_v1';

const DEFAULT_BROWSER_SETTINGS: BrowserSettings = {
  aiProvider: 'gemini',
  aiApiKey: '',
  discordWebhookUrl: '',
  discordChannelMode: 'auto',
  discordBotToken: '',
  discordAutoThread: true,
  sendPhotoToAi: false,
  attachJson: false,
  defaultEnableAi: true,
  defaultEnableDiscord: true,
};

interface ProgressStep {
  label: string;
  state: 'running' | 'ok' | 'warn' | 'skip';
  detail?: string;
}

export default function HomePage() {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [genres, setGenres] = useState<Genre[]>(DEFAULT_GENRES);
  const [selectedGenreId, setSelectedGenreId] = useState<string>(ALL_GENRE_ID);
  const [tree, setTree] = useState<MemoTreeNode[]>([]);
  const [keep, setKeep] = useState<number>(30);
  const [fetching, setFetching] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [replyTargetId, setReplyTargetId] = useState<number | null>(null);
  const [focusedNodeId, setFocusedNodeId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [runningFlowIds, setRunningFlowIds] = useState<number[]>([]);

  const [browserSettings, setBrowserSettings] = useState<BrowserSettings>(DEFAULT_BROWSER_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'warn'; text: string } | null>(
    null
  );
  const [progressSteps, setProgressSteps] = useState<ProgressStep[]>([]);
  const [lightbox, setLightbox] = useState<{ urls: string[]; index: number } | null>(null);

  const [editorModal, setEditorModal] = useState<{
    kind: 'mamezu' | 'photo';
    baseImageUrl?: string | null;
    initialDrawing?: Record<string, unknown> | null;
    onDone: (res: { drawing: Record<string, unknown>; pngDataUrl: string }) => void;
  } | null>(null);

  // Load browser-only secrets/settings
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_BROWSER);
      if (raw) {
        setBrowserSettings({ ...DEFAULT_BROWSER_SETTINGS, ...JSON.parse(raw) });
      }
    } catch {
      // ignore
    }
  }, []);

  const saveBrowserSettings = (next: BrowserSettings) => {
    setBrowserSettings(next);
    try {
      localStorage.setItem(STORAGE_KEY_BROWSER, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  // Auth check
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/me', { cache: 'no-store' });
        if (res.status === 401) {
          router.replace('/login');
          return;
        }
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
        }
      } finally {
        setAuthChecked(true);
      }
    })();
  }, [router]);

  const fetchMemos = useCallback(
    async (genreId: string = selectedGenreId) => {
      setFetching(true);
      try {
        const res = await fetch(`/api/memos?genre=${encodeURIComponent(genreId)}`, {
          cache: 'no-store',
        });
        if (res.status === 401) {
          router.replace('/login');
          return;
        }
        if (res.ok) {
          const data = await res.json();
          setTree(data.tree || []);
          setKeep(data.keep || 30);
          if (Array.isArray(data.genres)) setGenres(data.genres);
        }
      } finally {
        setFetching(false);
      }
    },
    [router, selectedGenreId]
  );

  useEffect(() => {
    if (user) {
      void fetchMemos(selectedGenreId);
    }
  }, [user, selectedGenreId, fetchMemos]);

  const handleRunFlow = async (
    memoId: number,
    onlyStep?: 'discordOriginal' | 'ai' | 'discordAi',
    overrides?: { skipDiscord?: boolean; skipAi?: boolean }
  ) => {
    setRunningFlowIds((prev) => [...prev, memoId]);
    setProgressSteps([
      {
        label: onlyStep === 'ai' ? '🤖 AI整理' : '💬 Discord/AIフロー',
        state: 'running',
        detail: '実行中...',
      },
    ]);
    try {
      const res = await fetch(`/api/memos/${memoId}/run-flow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookUrl: browserSettings.discordWebhookUrl,
          discordChannelMode: browserSettings.discordChannelMode,
          discordBotToken: browserSettings.discordBotToken,
          discordAutoThread: browserSettings.discordAutoThread,
          aiProvider: browserSettings.aiProvider,
          aiKey: browserSettings.aiApiKey,
          sendPhotoToAi: browserSettings.sendPhotoToAi,
          attachJson: browserSettings.attachJson,
          onlyStep: onlyStep || null,
          skipDiscord: overrides?.skipDiscord ?? false,
          skipAi: overrides?.skipAi ?? false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      let m = data.memo;

      // Browser-side fallback when VPS IP is geo-blocked by Gemini ("User location is not supported")
      const aiFail = (m?.state?.failures || []).find(
        (f: { step: string; reason: string }) =>
          f.step === 'ai' && /User location is not supported|FAILED_PRECONDITION/i.test(f.reason || '')
      );
      if (
        aiFail &&
        browserSettings.aiProvider === 'gemini' &&
        browserSettings.aiApiKey.trim() &&
        !overrides?.skipAi
      ) {
        try {
          setProgressSteps([
            { label: '🤖 AI整理（ブラウザ直接実行中...）', state: 'running' },
          ]);
          const aiResult = await organizeWithAi({
            provider: 'gemini',
            apiKey: browserSettings.aiApiKey.trim(),
            memo: m,
          });
          const nextFailures = (m.state?.failures || []).filter(
            (f: { step: string }) => f.step !== 'ai'
          );
          const putRes = await fetch(`/api/memos/${memoId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              aiResult,
              state: {
                ...m.state,
                aiAt: new Date().toISOString(),
                aiSkipped: null,
                failures: nextFailures,
              },
            }),
          });
          if (putRes.ok) {
            const putData = await putRes.json().catch(() => ({}));
            if (putData.memo) m = putData.memo;
            // Also post the AI result to Discord thread if Discord is enabled
            if (
              !overrides?.skipDiscord &&
              onlyStep !== 'ai' &&
              browserSettings.discordWebhookUrl.trim()
            ) {
              const dRes = await fetch(`/api/memos/${memoId}/run-flow`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  webhookUrl: browserSettings.discordWebhookUrl,
                  discordChannelMode: browserSettings.discordChannelMode,
                  discordBotToken: browserSettings.discordBotToken,
                  discordAutoThread: browserSettings.discordAutoThread,
                  onlyStep: 'discordAi',
                }),
              });
              const dData = await dRes.json().catch(() => ({}));
              if (dData.memo) m = dData.memo;
            }
          }
        } catch {
          // Keep original server error state if browser fallback also fails
        }
      }

      const steps: ProgressStep[] = [{ label: '💾 保存', state: 'ok' }];
      if (m?.state?.discordOriginalAt) {
        steps.push({
          label: m.discordThreadId ? '💬 Discordスレッド' : '💬 Discord',
          state: 'ok',
        });
      } else if (m?.state?.failures?.some((f: { step: string }) => f.step === 'discordOriginal')) {
        steps.push({ label: '💬 Discord', state: 'warn', detail: '失敗' });
      }
      if (m?.state?.aiAt) {
        steps.push({ label: '🤖 AI整理', state: 'ok' });
      } else if (m?.state?.aiSkipped) {
        steps.push({ label: '🤖 AI', state: 'skip', detail: m.state.aiSkipped });
      } else if (m?.state?.failures?.some((f: { step: string }) => f.step === 'ai')) {
        steps.push({ label: '🤖 AI', state: 'warn', detail: '失敗' });
      }
      setProgressSteps(steps);
      await fetchMemos(selectedGenreId);
    } finally {
      setRunningFlowIds((prev) => prev.filter((id) => id !== memoId));
    }
  };

  const handleSubmitMemo = async (payload: ComposerDraftPayload): Promise<boolean> => {
    setSubmitting(true);
    setStatusBanner(null);
    setProgressSteps([{ label: '💾 メモ保存', state: 'running' }]);
    try {
      const res = await fetch('/api/memos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: payload.title,
          body: payload.body,
          genreId: payload.genreId,
          parentId: payload.parentId,
          photoDataUrls: payload.photoDataUrls,
          editedPngDataUrl: payload.editedPngDataUrl,
          drawingPngDataUrl: payload.drawingPngDataUrl,
          drawing: payload.drawing,
          table: payload.table,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusBanner({ type: 'warn', text: data.error || '保存に失敗しました' });
        setProgressSteps([]);
        return false;
      }

      const savedId: number = data.memo.id;
      setReplyTargetId(null);

      const wantDiscord = payload.runDiscord && Boolean(browserSettings.discordWebhookUrl.trim());
      const wantAi = payload.runAi && Boolean(browserSettings.aiApiKey.trim());

      if (wantDiscord || wantAi) {
        await handleRunFlow(savedId, undefined, {
          skipDiscord: !wantDiscord,
          skipAi: !wantAi,
        });
      } else {
        setProgressSteps([{ label: '💾 メモ保存', state: 'ok' }]);
        await fetchMemos(selectedGenreId);
      }

      setStatusBanner({
        type: 'ok',
        text: payload.parentId
          ? `✅ 返信メモ #${savedId} をスレッドに追加しました`
          : `✅ メモ #${savedId} を保存しました`,
      });
      return true;
    } catch {
      setStatusBanner({ type: 'warn', text: '通信エラーが発生しました' });
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteMemo = async (id: number) => {
    const res = await fetch(`/api/memos/${id}`, { method: 'DELETE' });
    if (res.ok) {
      if (focusedNodeId === id) setFocusedNodeId(null);
      await fetchMemos(selectedGenreId);
    }
  };

  const handleSaveGenres = async (next: Genre[]) => {
    const res = await fetch('/api/genres', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ genres: next }),
    });
    if (res.ok) {
      const data = await res.json();
      setGenres(data.genres || next);
    }
  };

  const handleSaveKeep = async (nextKeep: number) => {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ keep: nextKeep }),
    });
    if (res.ok) {
      const data = await res.json();
      setKeep(data.keep);
      await fetchMemos(selectedGenreId);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.replace('/login');
  };

  // Helper to locate a focused branch node inside the forest
  const findNodeById = (nodes: MemoTreeNode[], id: number): MemoTreeNode | null => {
    for (const n of nodes) {
      if (n.id === id) return n;
      const found = findNodeById(n.children, id);
      if (found) return found;
    }
    return null;
  };

  // Optional keyword filter over tree
  const filterTreeByQuery = (nodes: MemoTreeNode[], q: string): MemoTreeNode[] => {
    if (!q.trim()) return nodes;
    const kw = q.trim().toLowerCase();
    const matches = (n: MemoTreeNode): boolean =>
      n.title.toLowerCase().includes(kw) ||
      n.body.toLowerCase().includes(kw) ||
      (n.aiResult?.summary || '').toLowerCase().includes(kw) ||
      n.children.some(matches);
    return nodes.filter(matches);
  };

  const activeGenres = genres.filter((g) => !g.archived);
  const configuredCount =
    (browserSettings.discordWebhookUrl.trim() ? 1 : 0) +
    (browserSettings.aiApiKey.trim() ? 1 : 0);

  const focusedNode = focusedNodeId != null ? findNodeById(tree, focusedNodeId) : null;
  const visibleNodes = filterTreeByQuery(focusedNode ? [focusedNode] : tree, searchQuery);

  if (!authChecked || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center text-xs text-gray-400">
        読み込み中...
      </div>
    );
  }

  return (
    <main className="max-w-2xl mx-auto px-4 py-5 min-h-screen text-gray-800 bg-white">
      {/* Fullscreen log-memo-v2 Mamezu / Photo Editor Modal */}
      {editorModal && (
        <MamezuEditorModal
          kind={editorModal.kind}
          baseImageUrl={editorModal.baseImageUrl}
          initialDrawing={editorModal.initialDrawing}
          onConfirm={(res) => {
            editorModal.onDone(res);
            setEditorModal(null);
          }}
          onCancel={() => setEditorModal(null)}
        />
      )}

      {/* Lightbox modal */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4 select-none"
          onClick={() => setLightbox(null)}
        >
          <div className="w-full max-w-3xl flex items-center justify-between text-white text-xs mb-3">
            <span className="font-mono">
              📷 {lightbox.index + 1} / {lightbox.urls.length} 枚目
            </span>
            <button
              type="button"
              onClick={() => setLightbox(null)}
              className="px-3 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-bold"
            >
              ✕ 閉じる
            </button>
          </div>
          <div
            className="relative flex items-center justify-center w-full max-w-3xl max-h-[78vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {lightbox.urls.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightbox({
                    ...lightbox,
                    index: (lightbox.index - 1 + lightbox.urls.length) % lightbox.urls.length,
                  })
                }
                className="absolute left-2 z-10 w-9 h-9 rounded-full bg-black/60 hover:bg-black text-white flex items-center justify-center border border-white/20"
              >
                ◀
              </button>
            )}
            <img
              src={lightbox.urls[lightbox.index]}
              alt="拡大画像"
              className="max-h-[75vh] max-w-full rounded-xl object-contain shadow-2xl"
            />
            {lightbox.urls.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightbox({
                    ...lightbox,
                    index: (lightbox.index + 1) % lightbox.urls.length,
                  })
                }
                className="absolute right-2 z-10 w-9 h-9 rounded-full bg-black/60 hover:bg-black text-white flex items-center justify-center border border-white/20"
              >
                ▶
              </button>
            )}
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <SettingsModal
          user={user}
          genres={genres}
          keep={keep}
          browserSettings={browserSettings}
          onSaveBrowserSettings={saveBrowserSettings}
          onSaveGenres={handleSaveGenres}
          onSaveKeep={handleSaveKeep}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Header (memo-app style) */}
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">LogMemo</h1>
            <span className="px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[10px] font-bold">
              v2 Next
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            多階層スレッド ＆ Discordスレッド連携メモ（{user.username}）
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1 shadow-2xs"
          >
            <span>⚙️ 設定</span>
            <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 text-[10px]">
              {configuredCount}/2
            </span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold"
          >
            ログアウト
          </button>
        </div>
      </header>

      {/* Genre Switcher bar: 統合 / プライベート / ワーク1 / ワーク2 ... */}
      <div className="mb-4 flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => {
            setSelectedGenreId(ALL_GENRE_ID);
            setFocusedNodeId(null);
          }}
          className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 border transition ${
            selectedGenreId === ALL_GENRE_ID
              ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
              : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
          }`}
        >
          🌐 統合
        </button>

        {activeGenres.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => {
              setSelectedGenreId(g.id);
              setFocusedNodeId(null);
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 border transition ${
              selectedGenreId === g.id
                ? 'bg-[#537cf4] text-white border-[#537cf4] shadow-sm'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            {g.icon} {g.name}
          </button>
        ))}

        <button
          type="button"
          onClick={() => setShowSettings(true)}
          className="px-2.5 py-1.5 rounded-full text-xs font-bold shrink-0 border border-dashed border-gray-300 text-gray-500 hover:text-gray-800 hover:border-gray-400"
          title="ジャンルの追加・名前変更"
        >
          ＋ ジャンル追加
        </button>
      </div>

      {/* Status Banner */}
      {statusBanner && (
        <div
          className={`mb-3 px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 ${
            statusBanner.type === 'ok'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-amber-50 text-amber-800 border border-amber-300'
          }`}
        >
          <span>{statusBanner.text}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="opacity-60 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Composer (memo-app style) */}
      <MemoComposer
        genres={genres}
        selectedGenreId={selectedGenreId}
        parentId={null}
        defaultEnableDiscord={browserSettings.defaultEnableDiscord}
        defaultEnableAi={browserSettings.defaultEnableAi}
        submitting={submitting}
        onSubmit={handleSubmitMemo}
        onOpenEditor={(opts) => setEditorModal(opts)}
      />

      {/* Progress Tracker */}
      {progressSteps.length > 0 && (
        <div className="mt-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center gap-1.5 text-[10px] text-gray-600">
          {progressSteps.map((st, idx) => (
            <React.Fragment key={st.label}>
              {idx > 0 && <span className="text-gray-300">›</span>}
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono ${
                  st.state === 'ok'
                    ? 'bg-emerald-50 text-emerald-700'
                    : st.state === 'warn'
                      ? 'bg-rose-50 text-rose-700 font-bold'
                      : st.state === 'running'
                        ? 'bg-blue-50 text-blue-700 animate-pulse'
                        : 'bg-gray-100 text-gray-400'
                }`}
              >
                <span>{st.label}</span>
                {st.detail && <span>({st.detail})</span>}
              </span>
            </React.Fragment>
          ))}
          <button
            type="button"
            onClick={() => setProgressSteps([])}
            className="ml-auto text-gray-400 hover:text-gray-600 px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Timeline / Multi-level Branching Thread Section */}
      <section className="mt-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-gray-600">
              スレッド履歴（
              {selectedGenreId === ALL_GENRE_ID
                ? '🌐 統合'
                : genres.find((g) => g.id === selectedGenreId)?.name || selectedGenreId}
              ）
            </span>
            <span className="text-[11px] text-gray-400">
              ルート保持上限: {keep}件
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="キーワード検索..."
              className="px-2.5 py-1 rounded-lg border border-gray-200 text-xs w-36 sm:w-44 focus:outline-none focus:border-[#537cf4]"
            />
            <button
              type="button"
              onClick={() => fetchMemos(selectedGenreId)}
              className="text-blue-600 hover:underline font-semibold"
            >
              🔄 再読込
            </button>
          </div>
        </div>

        {focusedNode && (
          <div className="px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between text-xs text-blue-800">
            <span className="font-bold truncate">
              🔍 スレッド分岐に集中表示中: #{focusedNode.id}{' '}
              {focusedNode.title || focusedNode.body.slice(0, 30)}
            </span>
            <button
              type="button"
              onClick={() => setFocusedNodeId(null)}
              className="px-2.5 py-1 rounded-lg bg-white border border-blue-300 text-blue-700 font-bold text-[11px] shrink-0"
            >
              ← 全体に戻る
            </button>
          </div>
        )}

        {fetching ? (
          <div className="text-center py-8 text-xs text-gray-400">読み込み中...</div>
        ) : visibleNodes.length === 0 ? (
          <div className="text-center py-10 text-xs text-gray-400 border border-dashed border-gray-200 rounded-xl">
            表示できるメモがまだありません。上の入力欄から最初のメモを作成してください。
          </div>
        ) : (
          <ThreadTree
            nodes={visibleNodes}
            genres={genres}
            selectedGenreId={selectedGenreId}
            replyTargetId={replyTargetId}
            onSetReplyTarget={setReplyTargetId}
            defaultEnableDiscord={browserSettings.defaultEnableDiscord}
            defaultEnableAi={browserSettings.defaultEnableAi}
            submitting={submitting}
            runningFlowIds={runningFlowIds}
            onSubmitReply={handleSubmitMemo}
            onDeleteMemo={handleDeleteMemo}
            onRunFlow={(id, step) => handleRunFlow(id, step)}
            onOpenLightbox={(urls, index) => setLightbox({ urls, index })}
            onOpenEditor={(opts) => setEditorModal(opts)}
            onFocusNode={(n) => setFocusedNodeId(n.id)}
          />
        )}
      </section>
    </main>
  );
}
