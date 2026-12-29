'use client';

import React, { useEffect, useState } from 'react';
import type { BrowserSettings, DiscordChannelMode, Genre, PublicUser } from '@/lib/types';

interface AdminUsageUser extends PublicUser {
  memoCount: number;
  attachmentCount: number;
  lastMemoAt: string | null;
  daysLeft: number | null;
  isProtected: boolean;
  isMaster?: boolean;
  canDelete?: boolean;
}

interface SettingsModalProps {
  user: PublicUser;
  genres: Genre[];
  keep: number;
  browserSettings: BrowserSettings;
  onSaveBrowserSettings: (next: BrowserSettings) => void;
  onSaveGenres: (next: Genre[]) => Promise<void>;
  onSaveKeep: (nextKeep: number) => Promise<void>;
  onClose: () => void;
}

const COLOR_OPTIONS = [
  { id: 'slate', label: 'グレー' },
  { id: 'blue', label: 'ブルー' },
  { id: 'emerald', label: 'グリーン' },
  { id: 'amber', label: 'アンバー' },
  { id: 'purple', label: 'パープル' },
  { id: 'rose', label: 'ローズ' },
  { id: 'cyan', label: 'シアン' },
];

const ICON_PRESETS = ['🏠', '💼', '🛠️', '🏗️', '📝', '💡', '📚', '🔧', '⭐', '📁'];

export default function SettingsModal({
  user,
  genres,
  keep,
  browserSettings,
  onSaveBrowserSettings,
  onSaveGenres,
  onSaveKeep,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<'genres' | 'integrations' | 'account' | 'admin'>('genres');
  const [draftGenres, setDraftGenres] = useState<Genre[]>(genres);
  const [newGenreName, setNewGenreName] = useState('');
  const [newGenreIcon, setNewGenreIcon] = useState('💼');
  const [newGenreColor, setNewGenreColor] = useState('blue');

  const [draftSettings, setDraftSettings] = useState<BrowserSettings>(browserSettings);
  const [draftKeep, setDraftKeep] = useState<number>(keep);
  const [showSecrets, setShowSecrets] = useState(false);

  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNew, setPwNew] = useState('');
  const [msg, setMsg] = useState('');

  const [adminUsers, setAdminUsers] = useState<AdminUsageUser[]>([]);
  const [adminNewName, setAdminNewName] = useState('');
  const [adminNewRole, setAdminNewRole] = useState<'user' | 'admin'>('user');
  const [adminOnce, setAdminOnce] = useState('');

  const loadAdminUsage = async () => {
    if (user.role !== 'admin') return;
    const res = await fetch('/api/admin/usage');
    if (res.ok) {
      const data = await res.json();
      setAdminUsers(data.users || []);
    }
  };

  useEffect(() => {
    if (tab === 'admin' && user.role === 'admin') {
      void loadAdminUsage();
    }
  }, [tab, user.role]);

  const handleAddGenre = () => {
    const name = newGenreName.trim();
    if (!name) return;
    const id = `g_${Date.now().toString(36)}`;
    setDraftGenres((prev) => [
      ...prev,
      {
        id,
        name,
        icon: newGenreIcon,
        color: newGenreColor,
        archived: false,
        order: prev.length,
      },
    ]);
    setNewGenreName('');
  };

  const handleSaveAll = async () => {
    setMsg('');
    onSaveBrowserSettings(draftSettings);
    await onSaveGenres(draftGenres);
    if (draftKeep !== keep) {
      await onSaveKeep(draftKeep);
    }
    setMsg('✅ 設定を保存しました');
    setTimeout(() => onClose(), 400);
  };

  const handleChangePassword = async () => {
    setMsg('');
    const res = await fetch('/api/me/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: pwCurrent, newPassword: pwNew }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMsg(`⚠️ ${data.error || '変更に失敗しました'}`);
      return;
    }
    setPwCurrent('');
    setPwNew('');
    setMsg('✅ パスワードを変更しました');
  };

  const handleAdminAdd = async () => {
    setAdminOnce('');
    const res = await fetch('/api/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: adminNewName.trim(), role: adminNewRole }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setAdminOnce(`⚠️ ${data.error || '追加できませんでした'}`);
      return;
    }
    setAdminNewName('');
    setAdminNewRole('user');
    setAdminOnce(
      `✅ ${data.user.username}（${data.user.role === 'admin' ? '管理者・90日削除対象外' : '一般'}）を追加しました。初期パスワード（今回1回のみ表示）: ${data.initialPassword}`
    );
    await loadAdminUsage();
  };

  const [adminConfirmDeleteId, setAdminConfirmDeleteId] = useState<number | null>(null);

  const handleAdminToggleDisable = async (u: AdminUsageUser) => {
    setAdminOnce('');
    const res = await fetch(`/api/admin/users/${u.id}/disable`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ disabled: !u.disabled }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setAdminOnce(`⚠️ ${data.error || '更新できませんでした'}`);
      return;
    }
    await loadAdminUsage();
  };

  const handleAdminResetPw = async (u: AdminUsageUser) => {
    setAdminOnce('');
    const res = await fetch(`/api/admin/users/${u.id}/reset-password`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setAdminOnce(`⚠️ ${data.error || 'リセットできませんでした'}`);
      return;
    }
    setAdminOnce(
      `🔑 ${u.username} の新パスワード（今回1回のみ表示）: ${data.initialPassword}`
    );
  };

  const handleAdminDelete = async (u: AdminUsageUser) => {
    setAdminOnce('');
    const res = await fetch(`/api/admin/users/${u.id}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    setAdminConfirmDeleteId(null);
    if (!res.ok) {
      setAdminOnce(`⚠️ ${data.error || '削除できませんでした'}`);
      return;
    }
    setAdminOnce(`🗑️ ユーザー「${u.username}」と関連メモ・添付ファイルを完全削除しました。`);
    await loadAdminUsage();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* memo-app style dark header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
          <h3 className="font-bold text-sm">⚙️ ジャンル管理・Discordスレッド・API・アカウント設定</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-300 hover:text-white px-2 text-sm"
          >
            ✕
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="flex border-b border-gray-200 bg-slate-50 px-3 pt-2 gap-1 shrink-0 text-xs font-bold">
          <button
            type="button"
            onClick={() => setTab('genres')}
            className={`px-3 py-2 rounded-t-lg ${
              tab === 'genres' ? 'bg-white border border-b-0 border-gray-200 text-blue-700' : 'text-gray-500'
            }`}
          >
            🗂️ ジャンル
          </button>
          <button
            type="button"
            onClick={() => setTab('integrations')}
            className={`px-3 py-2 rounded-t-lg ${
              tab === 'integrations'
                ? 'bg-white border border-b-0 border-gray-200 text-blue-700'
                : 'text-gray-500'
            }`}
          >
            💬 Discord / AI
          </button>
          <button
            type="button"
            onClick={() => setTab('account')}
            className={`px-3 py-2 rounded-t-lg ${
              tab === 'account' ? 'bg-white border border-b-0 border-gray-200 text-blue-700' : 'text-gray-500'
            }`}
          >
            👤 アカウント
          </button>
          {user.role === 'admin' && (
            <button
              type="button"
              onClick={() => setTab('admin')}
              className={`px-3 py-2 rounded-t-lg ${
                tab === 'admin' ? 'bg-white border border-b-0 border-gray-200 text-blue-700' : 'text-gray-500'
              }`}
            >
              🛡️ 管理者
            </button>
          )}
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
          {msg && (
            <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
              {msg}
            </div>
          )}

          {/* Tab 1: Genres */}
          {tab === 'genres' && (
            <div className="space-y-4">
              <p className="text-gray-500 leading-relaxed">
                工番システムから独立した自由なジャンルです。「統合」を選ぶと全ジャンルのスレッドを横断表示できます。
              </p>

              <div className="divide-y divide-gray-200 bg-white rounded-xl border border-gray-200">
                {draftGenres.map((g, idx) => (
                  <div key={g.id} className="p-2.5 flex flex-wrap items-center gap-2">
                    <select
                      value={g.icon}
                      onChange={(e) =>
                        setDraftGenres((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, icon: e.target.value } : x))
                        )
                      }
                      className="border border-gray-200 rounded-lg px-1.5 py-1 bg-slate-50"
                    >
                      {ICON_PRESETS.map((ic) => (
                        <option key={ic} value={ic}>
                          {ic}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={g.name}
                      onChange={(e) =>
                        setDraftGenres((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                        )
                      }
                      className="flex-1 min-w-[110px] border border-gray-200 rounded-lg px-2.5 py-1 font-bold text-gray-800"
                    />
                    <select
                      value={g.color}
                      onChange={(e) =>
                        setDraftGenres((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, color: e.target.value } : x))
                        )
                      }
                      className="border border-gray-200 rounded-lg px-2 py-1 text-[11px]"
                    >
                      {COLOR_OPTIONS.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftGenres((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, archived: !x.archived } : x))
                        )
                      }
                      className="px-2 py-1 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 text-[10px] font-bold text-gray-600"
                    >
                      {g.archived ? '↩️ 戻す' : '📦 非表示'}
                    </button>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="font-bold text-slate-700">＋ 新しいジャンルを追加（例: ワーク3、アイデア等）</div>
                <div className="flex flex-wrap gap-2">
                  <select
                    value={newGenreIcon}
                    onChange={(e) => setNewGenreIcon(e.target.value)}
                    className="border border-gray-300 rounded-xl px-2 py-1.5 bg-white"
                  >
                    {ICON_PRESETS.map((ic) => (
                      <option key={ic} value={ic}>
                        {ic}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newGenreName}
                    onChange={(e) => setNewGenreName(e.target.value)}
                    placeholder="ワーク3"
                    className="flex-1 min-w-[140px] border border-gray-300 rounded-xl px-3 py-1.5 bg-white"
                  />
                  <select
                    value={newGenreColor}
                    onChange={(e) => setNewGenreColor(e.target.value)}
                    className="border border-gray-300 rounded-xl px-2 py-1.5 bg-white"
                  >
                    {COLOR_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddGenre}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800"
                  >
                    追加
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Discord Thread & AI */}
          {tab === 'integrations' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-indigo-950">
                    💬 Discord スレッド投稿設定（このブラウザにのみ保存）
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSecrets((v) => !v)}
                    className="text-[11px] text-blue-700 font-bold hover:underline"
                  >
                    {showSecrets ? '🙈 隠す' : '👁️ 表示'}
                  </button>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Discord Webhook URL</label>
                  <input
                    type={showSecrets ? 'text' : 'password'}
                    value={draftSettings.discordWebhookUrl}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, discordWebhookUrl: e.target.value })
                    }
                    placeholder="https://discord.com/api/webhooks/..."
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 font-mono bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">チャンネル種別</label>
                    <select
                      value={draftSettings.discordChannelMode}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          discordChannelMode: e.target.value as DiscordChannelMode,
                        })
                      }
                      className="w-full border border-gray-300 rounded-xl px-2.5 py-2 bg-white font-semibold"
                    >
                      <option value="auto">自動判別（推奨）</option>
                      <option value="forum">フォーラムチャンネル（Bot不要でスレッド作成）</option>
                      <option value="text">通常テキストチャンネル</option>
                    </select>
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="flex items-center gap-2 font-bold text-gray-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draftSettings.discordAutoThread}
                        onChange={(e) =>
                          setDraftSettings({
                            ...draftSettings,
                            discordAutoThread: e.target.checked,
                          })
                        }
                      />
                      親メモごとにDiscordスレッドを作成
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">
                    Discord Bot Token（任意：通常テキストチャンネルで自動スレッド作成したい場合）
                  </label>
                  <input
                    type={showSecrets ? 'text' : 'password'}
                    value={draftSettings.discordBotToken}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, discordBotToken: e.target.value })
                    }
                    placeholder="フォーラムチャンネルの場合は空欄でOK"
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 font-mono bg-white"
                  />
                  <p className="text-[11px] text-indigo-800/80 mt-1 leading-relaxed">
                    ※ <strong>フォーラムチャンネルの Webhook</strong> を使うと Bot Token なしで自動的にメモごとのスレッドが作成され、子・孫メモやAI整理結果も同一スレッドに返信されます。
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-blue-50/50 border border-blue-200 space-y-3">
                <span className="font-bold text-slate-800 block">
                  🤖 AI整理・保持件数設定（APIキーはサーバーDBに保存しません）
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">使うAI</label>
                    <select
                      value={draftSettings.aiProvider}
                      onChange={(e) =>
                        setDraftSettings({
                          ...draftSettings,
                          aiProvider: e.target.value as BrowserSettings['aiProvider'],
                        })
                      }
                      className="w-full border border-gray-300 rounded-xl px-2.5 py-2 bg-white"
                    >
                      <option value="gemini">Gemini（動作対応）</option>
                      <option value="openai">OpenAI（選択のみ・未対応）</option>
                      <option value="claude">Claude（選択のみ・未対応）</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">
                      ルートメモ保持件数（20〜50）
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={50}
                      value={draftKeep}
                      onChange={(e) => setDraftKeep(Number(e.target.value))}
                      className="w-full border border-gray-300 rounded-xl px-3 py-2 bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Gemini API キー</label>
                  <input
                    type={showSecrets ? 'text' : 'password'}
                    value={draftSettings.aiApiKey}
                    onChange={(e) =>
                      setDraftSettings({ ...draftSettings, aiApiKey: e.target.value })
                    }
                    placeholder="AIzaSy..."
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 font-mono bg-white"
                  />
                </div>

                <div className="space-y-1.5 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftSettings.sendPhotoToAi}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, sendPhotoToAi: e.target.checked })
                      }
                    />
                    写真をAI整理へ送る（初期値: OFF）
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftSettings.attachJson}
                      onChange={(e) =>
                        setDraftSettings({ ...draftSettings, attachJson: e.target.checked })
                      }
                    />
                    豆図JSONをDiscordへ添付する（初期値: OFF）
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: Account */}
          {tab === 'account' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-bold text-gray-800">
                  ログイン中: {user.username}（{user.role === 'admin' ? '管理者' : '一般ユーザー'}）
                </div>
                <div className="text-gray-500">ログイン回数: {user.loginCount} 回</div>
              </div>

              <div className="space-y-2.5">
                <div className="font-bold text-gray-700">パスワード変更</div>
                <input
                  type="password"
                  value={pwCurrent}
                  onChange={(e) => setPwCurrent(e.target.value)}
                  placeholder="現在のパスワード"
                  className="w-full border border-gray-300 rounded-xl px-3 py-2"
                />
                <input
                  type="password"
                  value={pwNew}
                  onChange={(e) => setPwNew(e.target.value)}
                  placeholder="新しいパスワード（8文字以上）"
                  className="w-full border border-gray-300 rounded-xl px-3 py-2"
                />
                <button
                  type="button"
                  onClick={handleChangePassword}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800"
                >
                  パスワードを変更
                </button>
              </div>
            </div>
          )}

          {/* Tab 4: Admin */}
          {tab === 'admin' && user.role === 'admin' && (
            <div className="space-y-4">
              {adminOnce && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 font-mono text-[11px] break-all">
                  {adminOnce}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={adminNewName}
                  onChange={(e) => setAdminNewName(e.target.value)}
                  placeholder="追加ユーザー名（半角英数字・3〜32文字）"
                  className="flex-1 min-w-[160px] border border-gray-300 rounded-xl px-3 py-2"
                />
                <select
                  value={adminNewRole}
                  onChange={(e) => setAdminNewRole(e.target.value as 'user' | 'admin')}
                  className="border border-gray-300 rounded-xl px-2.5 py-2 bg-white font-bold text-gray-700"
                  title="アカウント種別"
                >
                  <option value="user">一般ユーザー（90日未使用で削除）</option>
                  <option value="admin">🛡️ 管理者（90日削除対象外）</option>
                </select>
                <button
                  type="button"
                  onClick={handleAdminAdd}
                  className="px-4 py-2 rounded-xl bg-[#537cf4] text-white font-bold hover:bg-[#436ce0]"
                >
                  追加
                </button>
              </div>

              <div className="divide-y divide-gray-200 rounded-xl border border-gray-200 overflow-hidden">
                {adminUsers.map((u) => (
                  <div key={u.id} className="p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-gray-800 flex items-center gap-1.5 flex-wrap">
                        <span>{u.username}</span>
                        {u.isMaster ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-900 text-[10px]">
                            👑 マスター（全削除権・90日削除対象外）
                          </span>
                        ) : u.role === 'admin' ? (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px]">
                            🛡️ 管理者（一般削除可・90日削除対象外）
                          </span>
                        ) : (
                          <span className="text-[10px] font-normal text-gray-500">(一般)</span>
                        )}
                        {u.disabled && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 text-[10px]">
                            無効
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-gray-500">
                        メモ {u.memoCount}件 / 添付 {u.attachmentCount}件 / ログイン {u.loginCount}回
                        {u.isProtected
                          ? ' / 🛡️ 90日自動削除の対象外'
                          : u.daysLeft != null
                            ? ` / 90日削除まで残り${u.daysLeft}日`
                            : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {u.canDelete && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleAdminToggleDisable(u)}
                            className="px-2 py-1 rounded border border-gray-300 bg-white hover:bg-gray-100 text-[10px] font-bold"
                          >
                            {u.disabled ? '有効化' : '無効化'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdminResetPw(u)}
                            className="px-2 py-1 rounded border border-gray-300 bg-white hover:bg-gray-100 text-[10px] font-bold"
                          >
                            PWリセット
                          </button>
                          {adminConfirmDeleteId === u.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleAdminDelete(u)}
                                className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold"
                              >
                                削除確定（メモも消去）
                              </button>
                              <button
                                type="button"
                                onClick={() => setAdminConfirmDeleteId(null)}
                                className="px-1.5 py-1 rounded bg-gray-100 text-gray-600 text-[10px]"
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setAdminConfirmDeleteId(u.id)}
                              className="px-2 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold"
                            >
                              🗑️ 削除
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 bg-gray-50 border-t border-gray-200 flex justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white border border-gray-300 text-xs font-bold text-gray-700"
          >
            閉じる
          </button>
          {(tab === 'genres' || tab === 'integrations') && (
            <button
              type="button"
              onClick={handleSaveAll}
              className="px-5 py-2 rounded-xl bg-[#537cf4] hover:bg-[#436ce0] text-white text-xs font-bold shadow-sm"
            >
              💾 設定を保存して適用
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
