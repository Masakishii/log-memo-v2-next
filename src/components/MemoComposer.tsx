'use client';

import React, { useRef, useState } from 'react';
import { TABLE_TEMPLATES } from '@/lib/csv';
import type { Genre, MemoTable } from '@/lib/types';

export interface ComposerDraftPayload {
  title: string;
  body: string;
  genreId: string;
  parentId: number | null;
  photoDataUrls: string[];
  editedPngDataUrl: string | null;
  drawingPngDataUrl: string | null;
  drawing: Record<string, unknown> | null;
  table: MemoTable | null;
  runDiscord: boolean;
  runAi: boolean;
}

interface MemoComposerProps {
  genres: Genre[];
  selectedGenreId: string;
  parentId?: number | null;
  replyLabel?: string;
  defaultEnableDiscord: boolean;
  defaultEnableAi: boolean;
  submitting: boolean;
  onSubmit: (payload: ComposerDraftPayload) => Promise<boolean>;
  onOpenEditor: (opts: {
    kind: 'mamezu' | 'photo';
    baseImageUrl?: string | null;
    initialDrawing?: Record<string, unknown> | null;
    onDone: (res: { drawing: Record<string, unknown>; pngDataUrl: string }) => void;
  }) => void;
  onCancelReply?: () => void;
  compact?: boolean;
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('画像読込失敗'));
    reader.readAsDataURL(file);
  });
}

export default function MemoComposer({
  genres,
  selectedGenreId,
  parentId = null,
  replyLabel,
  defaultEnableDiscord,
  defaultEnableAi,
  submitting,
  onSubmit,
  onOpenEditor,
  onCancelReply,
  compact = false,
}: MemoComposerProps) {
  const activeGenres = genres.filter((g) => !g.archived);
  const fallbackGenre = activeGenres[0]?.id || 'private';

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [postGenreId, setPostGenreId] = useState(
    selectedGenreId !== 'all' ? selectedGenreId : fallbackGenre
  );
  const [photos, setPhotos] = useState<string[]>([]);
  const [editedPng, setEditedPng] = useState<string | null>(null);
  const [drawingPng, setDrawingPng] = useState<string | null>(null);
  const [drawingJson, setDrawingJson] = useState<Record<string, unknown> | null>(null);
  const [showTable, setShowTable] = useState(false);
  const [tableName, setTableName] = useState('表');
  const [tableCells, setTableCells] = useState<string[][]>([
    ['項目', '内容・メモ', '備考'],
    ['', '', ''],
    ['', '', ''],
  ]);
  const [enableDiscord, setEnableDiscord] = useState(defaultEnableDiscord);
  const [enableAi, setEnableAi] = useState(defaultEnableAi);
  const [isListening, setIsListening] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Sync postGenreId when user switches genre tab (unless in "all" mode)
  React.useEffect(() => {
    if (selectedGenreId !== 'all') {
      setPostGenreId(selectedGenreId);
    }
  }, [selectedGenreId]);

  const startVoiceInput = () => {
    if (typeof window === 'undefined') return;
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec) {
      alert('このブラウザは音声入力（Web Speech API）に対応していません。');
      return;
    }
    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onstart: () => void;
      onend: () => void;
      onerror: () => void;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      start: () => void;
    };
    rec.lang = 'ja-JP';
    rec.interimResults = false;
    rec.onstart = () => setIsListening(true);
    rec.onend = () => setIsListening(false);
    rec.onerror = () => setIsListening(false);
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setBody((prev) => (prev ? `${prev}\n${transcript}` : transcript));
      }
    };
    rec.start();
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 6);
    if (!files.length) return;
    const urls = await Promise.all(files.map(fileToDataUrl));
    setPhotos((prev) => [...prev, ...urls].slice(0, 6));
    if (fileRef.current) fileRef.current.value = '';
  };

  const applyTemplate = (key: string) => {
    if (!key || !TABLE_TEMPLATES[key]) return;
    const tpl = TABLE_TEMPLATES[key];
    setTableName(tpl.name);
    setTableCells(tpl.cells.map((r) => [...r]));
    setShowTable(true);
  };

  const hasContent =
    Boolean(title.trim()) ||
    Boolean(body.trim()) ||
    photos.length > 0 ||
    Boolean(editedPng) ||
    Boolean(drawingPng) ||
    showTable;

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasContent || submitting) return;
    const ok = await onSubmit({
      title: title.trim(),
      body: body.trim(),
      genreId: postGenreId || fallbackGenre,
      parentId,
      photoDataUrls: photos,
      editedPngDataUrl: editedPng,
      drawingPngDataUrl: drawingPng,
      drawing: drawingJson,
      table: showTable ? { name: tableName || '表', cells: tableCells } : null,
      runDiscord: enableDiscord,
      runAi: enableAi,
    });
    if (ok) {
      setTitle('');
      setBody('');
      setPhotos([]);
      setEditedPng(null);
      setDrawingPng(null);
      setDrawingJson(null);
      setShowTable(false);
    }
  };

  const currentGenreObj = activeGenres.find((g) => g.id === postGenreId);

  return (
    <form
      onSubmit={handleFormSubmit}
      className={`bg-white rounded-2xl border border-gray-200 shadow-sm space-y-2.5 ${
        compact ? 'p-3 bg-slate-50/70 border-blue-200' : 'p-4'
      }`}
    >
      {replyLabel && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-xl px-3 py-1.5">
            <span className="font-bold truncate">🧵 経過・返信先: {replyLabel}</span>
            {onCancelReply && (
              <button
                type="button"
                onClick={onCancelReply}
                className="text-blue-500 hover:text-blue-800 font-bold ml-2 shrink-0"
              >
                ✕ 閉じる
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {['🔄 経過: ', '✅ 完了: ', '⚠️ 注意: ', '📞 連絡済: '].map((prefix) => (
              <button
                key={prefix}
                type="button"
                onClick={() => setBody((prev) => (prev ? `${prefix}${prev}` : prefix))}
                className="px-2 py-0.5 rounded-full bg-white border border-blue-200 hover:bg-blue-50 text-[10px] font-bold text-blue-800"
              >
                ＋{prefix.trim()}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={parentId ? '返信タイトル（任意）' : 'タイトル（任意）'}
          className="flex-1 px-3 py-1.5 rounded-xl border border-gray-100 bg-gray-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#537cf4]/30 text-xs font-semibold placeholder:text-gray-400"
        />
        {selectedGenreId === 'all' && !parentId && (
          <select
            value={postGenreId}
            onChange={(e) => setPostGenreId(e.target.value)}
            className="px-2 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-700 outline-none"
            title="投稿先ジャンル"
          >
            {activeGenres.map((g) => (
              <option key={g.id} value={g.id}>
                {g.icon} {g.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="relative">
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={
            parentId
              ? 'このメモへの返信・分岐メモを入力...'
              : `「${currentGenreObj ? `${currentGenreObj.icon} ${currentGenreObj.name}` : 'メモ'}」に入力...`
          }
          rows={compact ? 2 : 3}
          className="w-full p-3 pr-11 rounded-xl border border-gray-100 bg-gray-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#537cf4]/40 resize-none text-sm placeholder:text-gray-400"
        />
        <button
          type="button"
          onClick={startVoiceInput}
          title="音声入力"
          className={`absolute bottom-2.5 right-2.5 w-7 h-7 flex items-center justify-center rounded-full shadow-sm transition border ${
            isListening
              ? 'bg-red-500 text-white border-red-600 animate-pulse'
              : 'bg-white border-gray-200 text-gray-500 hover:text-gray-700'
          }`}
        >
          <span className="text-xs">{isListening ? '🔴' : '🎤'}</span>
        </button>
      </div>

      {/* 表エディタ */}
      {showTable && (
        <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600 font-medium">
            <div className="flex items-center gap-2">
              <span>📊 表入力</span>
              <select
                onChange={(e) => applyTemplate(e.target.value)}
                defaultValue=""
                className="px-2 py-0.5 rounded border border-gray-300 bg-white text-[11px]"
              >
                <option value="">テンプレート...</option>
                <option value="inspection">点検チェック</option>
                <option value="quantity">数量表</option>
                <option value="ky">KY記録</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => setShowTable(false)}
              className="text-gray-400 hover:text-gray-600"
            >
              ✕ 表を消す
            </button>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() =>
                setTableCells((prev) => [...prev, Array(prev[0]?.length || 3).fill('')])
              }
              className="px-2 py-0.5 text-[11px] bg-white border border-gray-300 rounded hover:bg-gray-100"
            >
              行＋
            </button>
            <button
              type="button"
              onClick={() =>
                setTableCells((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
              }
              className="px-2 py-0.5 text-[11px] bg-white border border-gray-300 rounded hover:bg-gray-100"
            >
              行－
            </button>
            <button
              type="button"
              onClick={() => setTableCells((prev) => prev.map((r) => [...r, '']))}
              className="px-2 py-0.5 text-[11px] bg-white border border-gray-300 rounded ml-2 hover:bg-gray-100"
            >
              列＋
            </button>
            <button
              type="button"
              onClick={() =>
                setTableCells((prev) =>
                  prev[0]?.length > 1 ? prev.map((r) => r.slice(0, -1)) : prev
                )
              }
              className="px-2 py-0.5 text-[11px] bg-white border border-gray-300 rounded hover:bg-gray-100"
            >
              列－
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-gray-300 text-xs bg-white">
              <tbody>
                {tableCells.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td key={ci} className="border border-gray-300 p-0.5">
                        <input
                          type="text"
                          value={cell}
                          placeholder={ri === 0 ? `列${ci + 1}` : ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTableCells((prev) =>
                              prev.map((r, rIdx) =>
                                rIdx === ri ? r.map((c, cIdx) => (cIdx === ci ? val : c)) : r
                              )
                            );
                          }}
                          className={`w-full p-1 outline-none text-xs ${
                            ri === 0 ? 'font-semibold bg-gray-50' : ''
                          }`}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 添付プレビュー（写真・編集写真・豆図） */}
      {(photos.length > 0 || editedPng || drawingPng) && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {photos.map((src, idx) => (
            <div key={`p_${idx}`} className="relative inline-block">
              <img
                src={src}
                alt={`写真${idx + 1}`}
                className="h-16 w-16 rounded-lg border border-gray-200 object-cover"
              />
              <span className="absolute bottom-0.5 left-0.5 bg-black/60 text-white text-[9px] px-1 rounded">
                写真{idx + 1}
              </span>
              <button
                type="button"
                onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                className="absolute -top-1.5 -right-1.5 bg-gray-700 text-white rounded-full w-4 h-4 flex items-center justify-center text-[10px] hover:bg-black"
              >
                ✕
              </button>
            </div>
          ))}
          {editedPng && (
            <div className="relative inline-block">
              <img
                src={editedPng}
                alt="編集済写真"
                className="h-16 w-16 rounded-lg border-2 border-blue-400 object-cover"
              />
              <span className="absolute bottom-0.5 left-0.5 bg-blue-600/80 text-white text-[9px] px-1 rounded">
                書込済
              </span>
              <button
                type="button"
                onClick={() => setEditedPng(null)}
                className="absolute -top-1.5 -right-1.5 bg-gray-700 text-white rounded-full w-4 h-4 flex items-center justify-center text-[10px] hover:bg-black"
              >
                ✕
              </button>
            </div>
          )}
          {drawingPng && (
            <div className="relative inline-block">
              <img
                src={drawingPng}
                alt="豆図"
                className="h-16 w-16 rounded-lg border-2 border-cyan-400 object-contain bg-white"
              />
              <span className="absolute bottom-0.5 left-0.5 bg-cyan-700/85 text-white text-[9px] px-1 rounded">
                豆図
              </span>
              <button
                type="button"
                onClick={() => {
                  setDrawingPng(null);
                  setDrawingJson(null);
                }}
                className="absolute -top-1.5 -right-1.5 bg-gray-700 text-white rounded-full w-4 h-4 flex items-center justify-center text-[10px] hover:bg-black"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      {/* アクションバー（memo-app 風） */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="cursor-pointer text-xs px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-gray-700 flex items-center gap-1 hover:bg-gray-50">
            <span>📷 写真{photos.length > 0 ? `(${photos.length})` : ''}</span>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handlePhotoSelect}
              className="hidden"
            />
          </label>

          {photos.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onOpenEditor({
                  kind: 'photo',
                  baseImageUrl: photos[0],
                  initialDrawing: drawingJson,
                  onDone: ({ drawing, pngDataUrl }) => {
                    setDrawingJson(drawing);
                    setEditedPng(pngDataUrl);
                  },
                })
              }
              className="text-xs px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 flex items-center gap-1"
            >
              <span>✍️ 写真に書込</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onOpenEditor({
                kind: 'mamezu',
                baseImageUrl: null,
                initialDrawing: drawingJson,
                onDone: ({ drawing, pngDataUrl }) => {
                  setDrawingJson(drawing);
                  setDrawingPng(pngDataUrl);
                },
              })
            }
            className="text-xs px-2.5 py-1.5 rounded-lg border border-cyan-200 bg-cyan-50/70 hover:bg-cyan-100 text-cyan-800 flex items-center gap-1"
          >
            <span>📐 豆図・描画</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            className={`text-xs px-2.5 py-1.5 rounded-lg border flex items-center gap-1 ${
              showTable
                ? 'border-blue-400 bg-blue-50 text-blue-700 font-bold'
                : 'border-gray-200 bg-white hover:bg-gray-50 text-gray-700'
            }`}
          >
            <span>📊 表</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 ml-auto">
          <button
            type="button"
            onClick={() => setEnableDiscord((v) => !v)}
            title="保存後にDiscordスレッドへ自動投稿する"
            className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold transition ${
              enableDiscord
                ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                : 'bg-gray-100 border-gray-200 text-gray-500'
            }`}
          >
            {enableDiscord ? '💬 Discord:ON' : '💬 Discord:OFF'}
          </button>

          <button
            type="button"
            onClick={() => setEnableAi((v) => !v)}
            title="保存後にAI整理を実行する"
            className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold transition ${
              enableAi
                ? 'bg-purple-50 border-purple-200 text-purple-700'
                : 'bg-gray-100 border-gray-200 text-gray-500'
            }`}
          >
            {enableAi ? '🤖 AI:ON' : '⚡ AI:OFF'}
          </button>

          <button
            type="submit"
            disabled={submitting || !hasContent}
            className="px-4 py-1.5 text-sm font-semibold rounded-lg text-white bg-[#537cf4] hover:bg-[#436ce0] disabled:opacity-40 transition"
          >
            {submitting ? '保存中...' : parentId ? '返信を保存' : 'メモ保存'}
          </button>
        </div>
      </div>
    </form>
  );
}
