'use client';

import React, { useState } from 'react';
import MemoComposer, { type ComposerDraftPayload } from './MemoComposer';
import type { Genre, MemoTreeNode } from '@/lib/types';

const DEPTH_BORDER_COLORS = [
  'border-l-blue-400',
  'border-l-emerald-400',
  'border-l-amber-400',
  'border-l-purple-400',
  'border-l-rose-400',
];

const GENRE_BADGE_STYLES: Record<string, string> = {
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  purple: 'bg-purple-50 text-purple-700 border-purple-200',
  rose: 'bg-rose-50 text-rose-700 border-rose-200',
  cyan: 'bg-cyan-50 text-cyan-800 border-cyan-200',
};

interface ThreadTreeProps {
  nodes: MemoTreeNode[];
  genres: Genre[];
  selectedGenreId: string;
  replyTargetId: number | null;
  onSetReplyTarget: (id: number | null) => void;
  defaultEnableDiscord: boolean;
  defaultEnableAi: boolean;
  submitting: boolean;
  runningFlowIds: number[];
  onSubmitReply: (payload: ComposerDraftPayload) => Promise<boolean>;
  onDeleteMemo: (id: number) => Promise<void>;
  onRunFlow: (memoId: number, onlyStep?: 'discordOriginal' | 'ai' | 'discordAi') => Promise<void>;
  onOpenLightbox: (urls: string[], index: number) => void;
  onOpenEditor: (opts: {
    kind: 'mamezu' | 'photo';
    baseImageUrl?: string | null;
    initialDrawing?: Record<string, unknown> | null;
    onDone: (res: { drawing: Record<string, unknown>; pngDataUrl: string }) => void;
  }) => void;
  onFocusNode?: (node: MemoTreeNode) => void;
}

function MemoNodeItem({
  node,
  genres,
  selectedGenreId,
  replyTargetId,
  onSetReplyTarget,
  defaultEnableDiscord,
  defaultEnableAi,
  submitting,
  runningFlowIds,
  onSubmitReply,
  onDeleteMemo,
  onRunFlow,
  onOpenLightbox,
  onOpenEditor,
  onFocusNode,
}: { node: MemoTreeNode } & Omit<ThreadTreeProps, 'nodes'>) {
  const [collapsed, setCollapsed] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const genreObj = genres.find((g) => g.id === node.genreId);
  const genreBadgeClass = GENRE_BADGE_STYLES[genreObj?.color || 'slate'] || GENRE_BADGE_STYLES.slate;
  const isRunning = runningFlowIds.includes(node.id);
  const isReplyingHere = replyTargetId === node.id;

  const imageUrls = (node.attachments || [])
    .filter((a) => a.kind === 'photo' || a.kind === 'edited' || a.kind === 'drawing')
    .map((a) => `/api/files/${node.id}/${encodeURIComponent(a.name)}`);

  const borderClass =
    node.depth > 0
      ? `border-l-2 ${DEPTH_BORDER_COLORS[(node.depth - 1) % DEPTH_BORDER_COLORS.length]} pl-3 sm:pl-4 ml-2 sm:ml-4`
      : '';

  const showBranchBadge = node.depth > 0 && node.siblingCount > 1;

  return (
    <div className={`${borderClass} ${node.depth > 0 ? 'mt-2.5' : ''}`}>
      <article
        className={`p-3.5 bg-white rounded-xl border transition space-y-2.5 ${
          isReplyingHere
            ? 'border-blue-400 ring-2 ring-blue-100 shadow-sm'
            : 'border-gray-200/90 hover:border-gray-300 shadow-2xs'
        }`}
      >
        {/* Top meta row */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-gray-500">
          <div className="flex flex-wrap items-center gap-1.5">
            {genreObj && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${genreBadgeClass}`}
              >
                {genreObj.icon} {genreObj.name}
              </span>
            )}

            {node.depth > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono font-bold">
                L{node.depth}
                {showBranchBadge ? ` 🌿分岐${node.branchIndex + 1}/${node.siblingCount}` : ' ↳返信'}
              </span>
            )}

            {node.discordThreadId ? (
              <span
                className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-bold"
                title={`Discord Thread ID: ${node.discordThreadId}`}
              >
                💬 Discordスレッド済
              </span>
            ) : node.state?.discordOriginalAt ? (
              <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-600 text-[10px] font-bold">
                Discord送信済
              </span>
            ) : null}

            {node.aiResult && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                ✅ AI整理済
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[10px] text-gray-400 font-mono">#{node.id}</span>
            {confirmDelete ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onDeleteMemo(node.id)}
                  className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold"
                >
                  {node.descendantCount > 0
                    ? `配下${node.descendantCount}件ごと削除`
                    : '削除確定'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px]"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="text-xs text-gray-300 hover:text-rose-500 p-0.5"
                title="削除"
              >
                🗑️
              </button>
            )}
          </div>
        </div>

        {/* Title & Body */}
        {node.title && <h3 className="text-sm font-bold text-gray-900">{node.title}</h3>}
        {node.body && (
          <p className="text-sm whitespace-pre-wrap leading-relaxed text-gray-800">{node.body}</p>
        )}

        {/* Table preview */}
        {node.table && Array.isArray(node.table.cells) && node.table.cells.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-gray-300 text-xs">
              <thead>
                <tr>
                  {node.table.cells[0].map((th, i) => (
                    <th
                      key={i}
                      className="border border-gray-300 bg-gray-50 p-1.5 text-left font-semibold"
                    >
                      {th}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {node.table.cells.slice(1).map((row, ri) => (
                  <tr key={ri}>
                    {row.map((td, ci) => (
                      <td key={ci} className="border border-gray-300 p-1.5">
                        {td}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Images */}
        {imageUrls.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1 pt-0.5">
            {imageUrls.map((url, idx) => (
              <button
                key={`${node.id}_img_${idx}`}
                type="button"
                onClick={() => onOpenLightbox(imageUrls, idx)}
                className="relative shrink-0 cursor-zoom-in group"
              >
                <img
                  src={url}
                  alt={`添付${idx + 1}`}
                  className={`${
                    imageUrls.length > 1 ? 'h-28 w-28' : 'max-h-48 w-auto'
                  } rounded-lg border border-gray-200 object-cover group-hover:opacity-90 transition`}
                  loading="lazy"
                />
              </button>
            ))}
          </div>
        )}

        {/* AI Result box */}
        {node.aiResult && (
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs space-y-1.5">
            <div className="font-bold text-amber-900">🤖 AI整理: {node.aiResult.summary}</div>
            {node.aiResult.bullets?.length > 0 && (
              <ul className="list-disc pl-4 space-y-0.5 text-gray-700">
                {node.aiResult.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            )}
            {node.aiResult.hazards?.length > 0 && (
              <div className="text-rose-800">
                <span className="font-bold">⚠️ 危険予知候補: </span>
                {node.aiResult.hazards.join(' / ')}
              </div>
            )}
            {node.aiResult.tags?.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {node.aiResult.tags.map((t, i) => (
                  <span
                    key={i}
                    className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-[10px] text-amber-900"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Failures (if any) */}
        {node.state?.failures && node.state.failures.length > 0 && (
          <div className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700 space-y-0.5">
            {node.state.failures.map((f, i) => (
              <div key={i}>
                ⚠️ {f.step}: {f.reason}
              </div>
            ))}
          </div>
        )}

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-gray-100">
          <div className="flex items-center gap-2 text-[11px] text-gray-400">
            <time>{new Date(node.createdAt).toLocaleString('ja-JP')}</time>
            {node.children.length > 0 && (
              <button
                type="button"
                onClick={() => setCollapsed((v) => !v)}
                className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[10px]"
              >
                {collapsed
                  ? `▶ スレッドを開く (${node.descendantCount}件)`
                  : `▼ 折りたたむ (${node.descendantCount}件)`}
              </button>
            )}
            {onFocusNode && node.children.length > 0 && (
              <button
                type="button"
                onClick={() => onFocusNode(node)}
                className="text-[10px] text-blue-600 hover:underline font-semibold"
                title="このスレッド分岐だけを表示"
              >
                🔍 集中表示
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSetReplyTarget(isReplyingHere ? null : node.id)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                isReplyingHere
                  ? 'bg-[#537cf4] border-[#537cf4] text-white'
                  : 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-700'
              }`}
            >
              {node.children.length > 0 ? '🌿 経過追加・分岐' : '📝 経過・返信を追加'}
            </button>

            {!node.state?.discordOriginalAt && (
              <button
                type="button"
                disabled={isRunning}
                onClick={() => onRunFlow(node.id, 'discordOriginal')}
                className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-bold disabled:opacity-40"
              >
                {isRunning ? '⏳' : '💬 Discord投稿'}
              </button>
            )}

            {!node.aiResult && (
              <button
                type="button"
                disabled={isRunning}
                onClick={() => onRunFlow(node.id, 'ai')}
                className="px-2 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-700 text-[11px] font-bold disabled:opacity-40"
              >
                {isRunning ? '⏳ 解析中...' : '🤖 AI整理'}
              </button>
            )}

            {node.aiResult && !node.state?.discordAiAt && (
              <button
                type="button"
                disabled={isRunning}
                onClick={() => onRunFlow(node.id, 'discordAi')}
                className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-[11px] font-bold disabled:opacity-40"
              >
                {isRunning ? '⏳' : '📤 AI結果をDiscordへ'}
              </button>
            )}
          </div>
        </div>
      </article>

      {/* Inline reply / branch composer */}
      {isReplyingHere && (
        <div className="mt-2 ml-3 sm:ml-5">
          <MemoComposer
            genres={genres}
            selectedGenreId={node.genreId}
            parentId={node.id}
            replyLabel={`#${node.id} ${node.title || node.body.slice(0, 28) || 'メモ'}`}
            defaultEnableDiscord={defaultEnableDiscord}
            defaultEnableAi={defaultEnableAi}
            submitting={submitting}
            onSubmit={onSubmitReply}
            onOpenEditor={onOpenEditor}
            onCancelReply={() => onSetReplyTarget(null)}
            compact
          />
        </div>
      )}

      {/* Recursive children (子・孫・ひ孫・分岐...) */}
      {!collapsed && node.children.length > 0 && (
        <div className="space-y-2">
          {node.children.map((child) => (
            <MemoNodeItem
              key={child.id}
              node={child}
              genres={genres}
              selectedGenreId={selectedGenreId}
              replyTargetId={replyTargetId}
              onSetReplyTarget={onSetReplyTarget}
              defaultEnableDiscord={defaultEnableDiscord}
              defaultEnableAi={defaultEnableAi}
              submitting={submitting}
              runningFlowIds={runningFlowIds}
              onSubmitReply={onSubmitReply}
              onDeleteMemo={onDeleteMemo}
              onRunFlow={onRunFlow}
              onOpenLightbox={onOpenLightbox}
              onOpenEditor={onOpenEditor}
              onFocusNode={onFocusNode}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function ThreadTree(props: ThreadTreeProps) {
  return (
    <div className="space-y-3.5">
      {props.nodes.map((node) => (
        <MemoNodeItem
          key={node.id}
          node={node}
          genres={props.genres}
          selectedGenreId={props.selectedGenreId}
          replyTargetId={props.replyTargetId}
          onSetReplyTarget={props.onSetReplyTarget}
          defaultEnableDiscord={props.defaultEnableDiscord}
          defaultEnableAi={props.defaultEnableAi}
          submitting={props.submitting}
          runningFlowIds={props.runningFlowIds}
          onSubmitReply={props.onSubmitReply}
          onDeleteMemo={props.onDeleteMemo}
          onRunFlow={props.onRunFlow}
          onOpenLightbox={props.onOpenLightbox}
          onOpenEditor={props.onOpenEditor}
          onFocusNode={props.onFocusNode}
        />
      ))}
    </div>
  );
}
