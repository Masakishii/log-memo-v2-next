'use client';

import React, { useEffect, useRef, useState } from 'react';

interface EditorInstance {
  setBgImage: (img: HTMLImageElement | null) => void;
  loadDrawing: (d: Record<string, unknown>) => void;
  getDrawing: () => Record<string, unknown>;
  canvas: HTMLCanvasElement;
}

declare global {
  interface Window {
    MEMO_PARTS?: unknown;
    MemoEditor?: new (container: HTMLElement, opts?: Record<string, unknown>) => EditorInstance;
  }
}

function loadScriptOnce(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if ((existing as HTMLScriptElement).dataset.loaded === '1') {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), {
        once: true,
      });
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.onload = () => {
      s.dataset.loaded = '1';
      resolve();
    };
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.body.appendChild(s);
  });
}

interface MamezuEditorModalProps {
  kind: 'mamezu' | 'photo';
  baseImageUrl?: string | null;
  initialDrawing?: Record<string, unknown> | null;
  onConfirm: (result: { drawing: Record<string, unknown>; pngDataUrl: string }) => void;
  onCancel: () => void;
}

export default function MamezuEditorModal({
  kind,
  baseImageUrl,
  initialDrawing,
  onConfirm,
  onCancel,
}: MamezuEditorModalProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<EditorInstance | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await loadScriptOnce('/parts.js');
        await loadScriptOnce('/editor.js');
        if (cancelled || !hostRef.current || !window.MemoEditor) return;

        const ed = new window.MemoEditor(hostRef.current, {
          kind,
          width: 900,
          height: 640,
        });
        editorRef.current = ed;

        if (initialDrawing) {
          ed.loadDrawing(initialDrawing);
        }

        if (baseImageUrl) {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            if (!cancelled) ed.setBgImage(img);
          };
          img.src = baseImageUrl;
        }
        setReady(true);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'エディタ読込エラー');
      }
    })();

    return () => {
      cancelled = true;
      editorRef.current = null;
    };
  }, [kind, baseImageUrl, initialDrawing]);

  const handleSave = () => {
    const ed = editorRef.current;
    if (!ed) return;
    const drawing = ed.getDrawing();
    const pngDataUrl = ed.canvas.toDataURL('image/png');
    onConfirm({ drawing, pngDataUrl });
  };

  const handleDownloadJson = () => {
    const ed = editorRef.current;
    if (!ed) return;
    const blob = new Blob([JSON.stringify(ed.getDrawing(), null, 2)], {
      type: 'application/json',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mamezu_${Date.now()}.json`;
    a.click();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col h-[100dvh] w-screen overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-900 text-white border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold"
          >
            ✕ 閉じる
          </button>
          <span className="text-xs font-bold text-slate-200">
            {kind === 'photo' ? '✍️ 写真への書き込み（log-memo v2 エディタ）' : '📐 豆図・描画エディタ'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadJson}
            disabled={!ready}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold disabled:opacity-40"
          >
            JSON保存
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!ready}
            className="px-4 py-1.5 rounded-lg bg-[#537cf4] hover:bg-[#436ce0] text-white text-xs font-bold shadow disabled:opacity-40"
          >
            ✅ メモに添付
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-900 text-rose-100 text-xs text-center">{error}</div>
      )}

      <div ref={hostRef} className="lm-editor-host flex-1 min-h-0 flex flex-col" />
    </div>
  );
}
