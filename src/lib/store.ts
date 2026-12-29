import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { hashPassword, isStaleUser } from './users';
import { collectSubtreeIds } from './tree';
import {
  DEFAULT_GENRES,
  type FlowState,
  type Genre,
  type MemoRecord,
  type UserRecord,
  type UserRole,
} from './types';

export const VERSION = 'log-memo-v2-next-threads-20261229';
export const MIN_KEEP = 20;
export const MAX_KEEP = 50;
export const DEFAULT_KEEP = 30;

export function clampKeep(n: unknown): number {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v)) return DEFAULT_KEEP;
  return Math.min(MAX_KEEP, Math.max(MIN_KEEP, v));
}

export function emptyState(): FlowState {
  return {
    savedAt: null,
    discordOriginalAt: null,
    aiAt: null,
    discordAiAt: null,
    aiSkipped: null,
    failures: [],
  };
}

export function memoTags(memo: MemoRecord): string[] {
  const tags: string[] = [];
  if (memo.attachments?.some((a) => a.kind === 'photo' || a.kind === 'edited')) tags.push('写真あり');
  if (memo.drawing) tags.push('豆図あり');
  if (memo.table) tags.push('表あり');
  if (memo.aiResult) tags.push('AI整理済');
  if (memo.discordThreadId) tags.push('Discordスレッド済');
  else if (memo.state?.discordOriginalAt) tags.push('Discord投稿済');
  return tags;
}

export function normalizeGenres(list?: Genre[] | null): Genre[] {
  if (!Array.isArray(list) || list.length === 0) {
    return DEFAULT_GENRES.map((g) => ({ ...g }));
  }
  const seen = new Set<string>();
  const out: Genre[] = [];
  list.forEach((g, idx) => {
    if (!g || typeof g.id !== 'string' || !g.id.trim() || g.id === 'all') return;
    const id = g.id.trim().slice(0, 40);
    if (seen.has(id)) return;
    seen.add(id);
    out.push({
      id,
      name: String(g.name || id).trim().slice(0, 40) || id,
      icon: String(g.icon || '📁').slice(0, 4),
      color: String(g.color || 'slate').slice(0, 20),
      archived: Boolean(g.archived),
      order: Number.isFinite(Number(g.order)) ? Number(g.order) : idx,
    });
  });
  return out.length > 0 ? out.sort((a, b) => a.order - b.order) : DEFAULT_GENRES.map((g) => ({ ...g }));
}

/**
 * Prune based on ROOT memos only so thread replies (child/grandchild) do not push out active roots.
 * When a root memo is pruned, its entire subtree is removed together with its attachments.
 */
export function pruneRootTargets(memos: MemoRecord[], keep: number): MemoRecord[] {
  const roots = memos
    .filter((m) => m.parentId == null)
    .sort((a, b) => {
      const dt = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      return dt !== 0 ? dt : b.id - a.id;
    });
  return roots.slice(clampKeep(keep));
}

export interface MemoStore {
  init(): Promise<void>;
  ping(): Promise<boolean>;
  getKeep(userId?: number | null): Promise<number>;
  setKeep(n: number, userId?: number | null): Promise<number>;
  getGenres(userId: number): Promise<Genre[]>;
  setGenres(userId: number, genres: Genre[]): Promise<Genre[]>;
  listUsers(): Promise<UserRecord[]>;
  getUserById(id: number): Promise<UserRecord | null>;
  getUserByName(name: string): Promise<UserRecord | null>;
  createUser(args: { username: string; passwordHash: string; role?: UserRole }): Promise<UserRecord>;
  updateUser(id: number, patch: Partial<UserRecord>): Promise<UserRecord | null>;
  deleteUser(id: number): Promise<boolean>;
  purgeStaleUsers(protectedId: number | null, nowMs?: number): Promise<number>;
  assignOrphanMemos(adminId: number): Promise<number>;
  list(userId?: number): Promise<MemoRecord[]>;
  get(id: number, userId?: number): Promise<MemoRecord | null>;
  add(data: Partial<MemoRecord>): Promise<MemoRecord>;
  update(id: number, patch: Partial<MemoRecord>, userId?: number): Promise<MemoRecord | null>;
  remove(id: number, userId?: number): Promise<boolean>;
  prune(userId?: number | null): Promise<number>;
}

export class MemoryStore implements MemoStore {
  rows: MemoRecord[] = [];
  seq = 0;
  keep = DEFAULT_KEEP;
  keeps = new Map<number, number>();
  genresByUser = new Map<number, Genre[]>();
  users: UserRecord[] = [];
  userSeq = 0;
  attachmentsDir?: string;
  onDeleteFiles?: (memo: MemoRecord) => void;

  constructor({
    attachmentsDir,
    onDeleteFiles,
  }: { attachmentsDir?: string; onDeleteFiles?: (memo: MemoRecord) => void } = {}) {
    this.attachmentsDir = attachmentsDir;
    this.onDeleteFiles = onDeleteFiles;
  }

  async init() {}
  async ping() {
    return true;
  }

  async getKeep(userId?: number | null) {
    if (userId != null) return this.keeps.get(Number(userId)) ?? DEFAULT_KEEP;
    return this.keep;
  }

  async setKeep(n: number, userId?: number | null) {
    const v = clampKeep(n);
    if (userId != null) {
      this.keeps.set(Number(userId), v);
      await this.prune(Number(userId));
      return v;
    }
    this.keep = v;
    await this.prune();
    return this.keep;
  }

  async getGenres(userId: number): Promise<Genre[]> {
    return normalizeGenres(this.genresByUser.get(Number(userId)));
  }

  async setGenres(userId: number, genres: Genre[]): Promise<Genre[]> {
    const norm = normalizeGenres(genres);
    this.genresByUser.set(Number(userId), norm);
    return norm;
  }

  async listUsers() {
    return [...this.users].sort((a, b) => a.id - b.id);
  }
  async getUserById(id: number) {
    return this.users.find((u) => u.id === Number(id)) || null;
  }
  async getUserByName(name: string) {
    return this.users.find((u) => u.username === String(name)) || null;
  }
  async createUser({
    username,
    passwordHash,
    role = 'user',
  }: {
    username: string;
    passwordHash: string;
    role?: UserRole;
  }) {
    if (await this.getUserByName(username)) {
      throw Object.assign(new Error('username already exists'), { status: 409 });
    }
    const user: UserRecord = {
      id: ++this.userSeq,
      username: String(username),
      passwordHash,
      role: role === 'admin' ? 'admin' : 'user',
      disabled: false,
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
      loginCount: 0,
    };
    this.users.push(user);
    return user;
  }

  async updateUser(id: number, patch: Partial<UserRecord>) {
    const u = await this.getUserById(id);
    if (!u) return null;
    if (patch.passwordHash !== undefined) u.passwordHash = patch.passwordHash;
    if (patch.disabled !== undefined) u.disabled = Boolean(patch.disabled);
    if (patch.role !== undefined) u.role = patch.role === 'admin' ? 'admin' : 'user';
    if (patch.lastLoginAt !== undefined) u.lastLoginAt = patch.lastLoginAt;
    if (patch.loginCount !== undefined) u.loginCount = Math.max(0, Math.floor(Number(patch.loginCount)) || 0);
    return u;
  }

  async deleteUser(id: number) {
    const u = await this.getUserById(id);
    if (!u) return false;
    const mine = this.rows.filter((r) => r.ownerId === u.id);
    for (const m of mine) this.deleteFiles(m);
    this.rows = this.rows.filter((r) => r.ownerId !== u.id);
    this.keeps.delete(u.id);
    this.genresByUser.delete(u.id);
    this.users = this.users.filter((x) => x.id !== u.id);
    return true;
  }

  async purgeStaleUsers(protectedId: number | null, nowMs = Date.now()) {
    const targets = (await this.listUsers()).filter((u) => isStaleUser(u, nowMs, protectedId));
    for (const u of targets) await this.deleteUser(u.id);
    return targets.length;
  }

  async assignOrphanMemos(adminId: number) {
    let n = 0;
    for (const m of this.rows) {
      if (m.ownerId == null) {
        m.ownerId = Number(adminId);
        n++;
      }
    }
    return n;
  }

  owns(m: MemoRecord, userId?: number) {
    return userId === undefined || m.ownerId === Number(userId);
  }

  async list(userId?: number) {
    return [...this.rows]
      .filter((r) => this.owns(r, userId))
      .sort((a, b) => b.id - a.id);
  }

  async get(id: number, userId?: number) {
    const m = this.rows.find((r) => r.id === Number(id)) || null;
    return m && this.owns(m, userId) ? m : null;
  }

  async add(data: Partial<MemoRecord>) {
    const now = new Date().toISOString();
    const id = ++this.seq;
    const parentId = data.parentId != null ? Number(data.parentId) : null;
    let rootId = data.rootId != null ? Number(data.rootId) : null;
    if (parentId != null && rootId == null) {
      const parent = this.rows.find((r) => r.id === parentId);
      rootId = parent ? parent.rootId ?? parent.id : parentId;
    } else if (parentId == null) {
      rootId = id;
    }

    const memo: MemoRecord = {
      id,
      ownerId: data.ownerId ?? null,
      parentId,
      rootId,
      genreId: String(data.genreId || 'private'),
      title: data.title || '',
      body: data.body || '',
      source: data.source || 'web',
      drawing: data.drawing || null,
      table: data.table || null,
      attachments: data.attachments || [],
      aiResult: data.aiResult || null,
      state: { ...emptyState(), savedAt: now, ...(data.state || {}) },
      discordThreadId: data.discordThreadId || null,
      discordMessageId: data.discordMessageId || null,
      createdAt: data.createdAt || now,
      updatedAt: data.updatedAt || now,
    };
    this.rows.push(memo);
    if (parentId == null) {
      await this.prune(memo.ownerId == null ? undefined : memo.ownerId);
    }
    return memo;
  }

  async update(id: number, patch: Partial<MemoRecord>, userId?: number) {
    const m = await this.get(id, userId);
    if (!m) return null;
    Object.assign(m, patch, {
      id: m.id,
      ownerId: m.ownerId,
      updatedAt: new Date().toISOString(),
    });
    return m;
  }

  async remove(id: number, userId?: number) {
    const m = await this.get(id, userId);
    if (!m) return false;
    const mine = this.rows.filter((r) => this.owns(r, userId));
    const subIds = new Set(collectSubtreeIds(mine, m.id));
    for (const r of this.rows) {
      if (subIds.has(r.id)) this.deleteFiles(r);
    }
    this.rows = this.rows.filter((r) => !subIds.has(r.id));
    return true;
  }

  deleteFiles(memo: MemoRecord) {
    if (this.onDeleteFiles) this.onDeleteFiles(memo);
    if (this.attachmentsDir && memo.attachments?.length) {
      const dir = path.join(this.attachmentsDir, String(memo.id));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  async prune(userId?: number | null) {
    const groups =
      userId !== undefined && userId !== null
        ? [Number(userId)]
        : [...new Set(this.rows.map((r) => r.ownerId))];
    let removed = 0;
    for (const g of groups) {
      const mine = this.rows.filter((r) => r.ownerId === g);
      const keep = g == null ? this.keep : this.keeps.get(g) ?? DEFAULT_KEEP;
      const targets = pruneRootTargets(mine, keep);
      for (const t of targets) {
        await this.remove(t.id);
        removed++;
      }
    }
    return removed;
  }
}

export class PgStore implements MemoStore {
  attachmentsDir?: string;
  onDeleteFiles?: (memo: MemoRecord) => void;
  pool: import('pg').Pool | null = null;
  keepCache = DEFAULT_KEEP;
  keepByUser = new Map<number, number>();

  constructor({
    attachmentsDir,
    onDeleteFiles,
  }: { attachmentsDir?: string; onDeleteFiles?: (memo: MemoRecord) => void } = {}) {
    this.attachmentsDir = attachmentsDir;
    this.onDeleteFiles = onDeleteFiles;
  }

  async init() {
    const { default: pg } = await import('pg');
    this.pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL || undefined,
      host: process.env.PGHOST || '127.0.0.1',
      port: Number(process.env.PGPORT || 5432),
      database: process.env.PGDATABASE || 'log_memo_v2',
      user: process.env.PGUSER || 'log_memo_v2',
      password: process.env.PGPASSWORD || undefined,
      max: 6,
    });
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS public.memos_v2 (
        id BIGSERIAL PRIMARY KEY,
        title TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT 'web',
        drawing JSONB,
        tables JSONB,
        attachments JSONB NOT NULL DEFAULT '[]',
        ai_result JSONB,
        state JSONB NOT NULL DEFAULT '{}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS public.settings_v2 (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS public.users_v2 (
        id BIGSERIAL PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        disabled BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      ALTER TABLE public.memos_v2 ADD COLUMN IF NOT EXISTS owner_id BIGINT;
      ALTER TABLE public.memos_v2 ADD COLUMN IF NOT EXISTS parent_id BIGINT;
      ALTER TABLE public.memos_v2 ADD COLUMN IF NOT EXISTS root_id BIGINT;
      ALTER TABLE public.memos_v2 ADD COLUMN IF NOT EXISTS genre_id TEXT NOT NULL DEFAULT 'private';
      ALTER TABLE public.memos_v2 ADD COLUMN IF NOT EXISTS discord_thread_id TEXT;
      ALTER TABLE public.memos_v2 ADD COLUMN IF NOT EXISTS discord_message_id TEXT;
      ALTER TABLE public.users_v2 ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
      ALTER TABLE public.users_v2 ADD COLUMN IF NOT EXISTS login_count INTEGER NOT NULL DEFAULT 0;
      CREATE INDEX IF NOT EXISTS idx_memos_v2_owner_parent ON public.memos_v2(owner_id, parent_id);
      CREATE INDEX IF NOT EXISTS idx_memos_v2_owner_genre ON public.memos_v2(owner_id, genre_id);
    `);
    const { rows } = await this.pool.query(
      "SELECT value FROM public.settings_v2 WHERE key='keep'"
    );
    if (rows[0]) this.keepCache = clampKeep(rows[0].value);
  }

  private getPool() {
    if (!this.pool) throw new Error('PgStore not initialized');
    return this.pool;
  }

  rowToMemo(r: Record<string, unknown>): MemoRecord {
    return {
      id: Number(r.id),
      ownerId: r.owner_id == null ? null : Number(r.owner_id),
      parentId: r.parent_id == null ? null : Number(r.parent_id),
      rootId: r.root_id == null ? Number(r.id) : Number(r.root_id),
      genreId: String(r.genre_id || 'private'),
      title: String(r.title || ''),
      body: String(r.body || ''),
      source: String(r.source || 'web'),
      drawing: (r.drawing as Record<string, unknown>) || null,
      table: (r.tables as MemoRecord['table']) || null,
      attachments: (r.attachments as MemoRecord['attachments']) || [],
      aiResult: (r.ai_result as MemoRecord['aiResult']) || null,
      state: { ...emptyState(), ...((r.state as Partial<FlowState>) || {}) },
      discordThreadId: r.discord_thread_id ? String(r.discord_thread_id) : null,
      discordMessageId: r.discord_message_id ? String(r.discord_message_id) : null,
      createdAt: new Date(String(r.created_at)).toISOString(),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
    };
  }

  rowToUser(r: Record<string, unknown>): UserRecord {
    return {
      id: Number(r.id),
      username: String(r.username),
      passwordHash: String(r.password_hash),
      role: r.role === 'admin' ? 'admin' : 'user',
      disabled: Boolean(r.disabled),
      createdAt: new Date(String(r.created_at)).toISOString(),
      lastLoginAt: r.last_login_at ? new Date(String(r.last_login_at)).toISOString() : null,
      loginCount: Number(r.login_count || 0),
    };
  }

  async ping() {
    await this.getPool().query('SELECT 1');
    return true;
  }

  async getGenres(userId: number): Promise<Genre[]> {
    const { rows } = await this.getPool().query(
      'SELECT value FROM public.settings_v2 WHERE key=$1',
      [`genres:${Number(userId)}`]
    );
    if (!rows[0]) return normalizeGenres(null);
    try {
      return normalizeGenres(JSON.parse(rows[0].value));
    } catch {
      return normalizeGenres(null);
    }
  }

  async setGenres(userId: number, genres: Genre[]): Promise<Genre[]> {
    const norm = normalizeGenres(genres);
    await this.getPool().query(
      'INSERT INTO public.settings_v2(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value',
      [`genres:${Number(userId)}`, JSON.stringify(norm)]
    );
    return norm;
  }

  async listUsers() {
    const { rows } = await this.getPool().query('SELECT * FROM public.users_v2 ORDER BY id');
    return rows.map((r) => this.rowToUser(r));
  }

  async getUserById(id: number) {
    const { rows } = await this.getPool().query('SELECT * FROM public.users_v2 WHERE id=$1', [
      Number(id),
    ]);
    return rows[0] ? this.rowToUser(rows[0]) : null;
  }

  async getUserByName(name: string) {
    const { rows } = await this.getPool().query(
      'SELECT * FROM public.users_v2 WHERE username=$1',
      [String(name)]
    );
    return rows[0] ? this.rowToUser(rows[0]) : null;
  }

  async createUser({
    username,
    passwordHash,
    role = 'user',
  }: {
    username: string;
    passwordHash: string;
    role?: UserRole;
  }) {
    try {
      const { rows } = await this.getPool().query(
        'INSERT INTO public.users_v2 (username, password_hash, role) VALUES ($1,$2,$3) RETURNING *',
        [String(username), passwordHash, role === 'admin' ? 'admin' : 'user']
      );
      return this.rowToUser(rows[0]);
    } catch (e: unknown) {
      if ((e as { code?: string })?.code === '23505') {
        throw Object.assign(new Error('username already exists'), { status: 409 });
      }
      throw e;
    }
  }

  async updateUser(id: number, patch: Partial<UserRecord>) {
    const cur = await this.getUserById(id);
    if (!cur) return null;
    const m = { ...cur, ...patch };
    await this.getPool().query(
      'UPDATE public.users_v2 SET password_hash=$1, disabled=$2, role=$3, last_login_at=$4, login_count=$5 WHERE id=$6',
      [
        m.passwordHash,
        Boolean(m.disabled),
        m.role === 'admin' ? 'admin' : 'user',
        m.lastLoginAt ? new Date(m.lastLoginAt).toISOString() : null,
        Math.max(0, Math.floor(Number(m.loginCount)) || 0),
        cur.id,
      ]
    );
    return this.getUserById(cur.id);
  }

  async deleteUser(id: number) {
    const u = await this.getUserById(id);
    if (!u) return false;
    const mine = await this.list(u.id);
    for (const m of mine) this.deleteFiles(m);
    await this.getPool().query('DELETE FROM public.memos_v2 WHERE owner_id=$1', [u.id]);
    await this.getPool().query('DELETE FROM public.settings_v2 WHERE key IN ($1,$2)', [
      `keep:${u.id}`,
      `genres:${u.id}`,
    ]);
    this.keepByUser.delete(u.id);
    await this.getPool().query('DELETE FROM public.users_v2 WHERE id=$1', [u.id]);
    return true;
  }

  async purgeStaleUsers(protectedId: number | null, nowMs = Date.now()) {
    const targets = (await this.listUsers()).filter((u) => isStaleUser(u, nowMs, protectedId));
    for (const u of targets) await this.deleteUser(u.id);
    return targets.length;
  }

  async assignOrphanMemos(adminId: number) {
    const r = await this.getPool().query(
      'UPDATE public.memos_v2 SET owner_id=$1 WHERE owner_id IS NULL',
      [Number(adminId)]
    );
    return r.rowCount || 0;
  }

  async getKeep(userId?: number | null) {
    if (userId == null) return this.keepCache;
    const id = Number(userId);
    if (this.keepByUser.has(id)) return this.keepByUser.get(id)!;
    const { rows } = await this.getPool().query(
      'SELECT value FROM public.settings_v2 WHERE key=$1',
      [`keep:${id}`]
    );
    const v = rows[0] ? clampKeep(rows[0].value) : DEFAULT_KEEP;
    this.keepByUser.set(id, v);
    return v;
  }

  async setKeep(n: number, userId?: number | null) {
    const v = clampKeep(n);
    if (userId == null) {
      this.keepCache = v;
      await this.getPool().query(
        "INSERT INTO public.settings_v2(key,value) VALUES('keep',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",
        [String(v)]
      );
      await this.prune();
      return v;
    }
    const id = Number(userId);
    this.keepByUser.set(id, v);
    await this.getPool().query(
      'INSERT INTO public.settings_v2(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value',
      [`keep:${id}`, String(v)]
    );
    await this.prune(id);
    return v;
  }

  async list(userId?: number) {
    const { rows } =
      userId === undefined
        ? await this.getPool().query(
            'SELECT * FROM public.memos_v2 ORDER BY created_at DESC, id DESC'
          )
        : await this.getPool().query(
            'SELECT * FROM public.memos_v2 WHERE owner_id=$1 ORDER BY created_at DESC, id DESC',
            [Number(userId)]
          );
    return rows.map((r) => this.rowToMemo(r));
  }

  async get(id: number, userId?: number) {
    const { rows } =
      userId === undefined
        ? await this.getPool().query('SELECT * FROM public.memos_v2 WHERE id=$1', [Number(id)])
        : await this.getPool().query(
            'SELECT * FROM public.memos_v2 WHERE id=$1 AND owner_id=$2',
            [Number(id), Number(userId)]
          );
    return rows[0] ? this.rowToMemo(rows[0]) : null;
  }

  async add(data: Partial<MemoRecord>) {
    const parentId = data.parentId != null ? Number(data.parentId) : null;
    let rootId = data.rootId != null ? Number(data.rootId) : null;
    if (parentId != null && rootId == null) {
      const parent = await this.get(parentId, data.ownerId ?? undefined);
      rootId = parent ? parent.rootId ?? parent.id : parentId;
    }

    const { rows } = await this.getPool().query(
      `INSERT INTO public.memos_v2
        (title, body, source, drawing, tables, attachments, ai_result, state, owner_id, parent_id, root_id, genre_id, discord_thread_id, discord_message_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING *`,
      [
        data.title || '',
        data.body || '',
        data.source || 'web',
        data.drawing ? JSON.stringify(data.drawing) : null,
        data.table ? JSON.stringify(data.table) : null,
        JSON.stringify(data.attachments || []),
        data.aiResult ? JSON.stringify(data.aiResult) : null,
        JSON.stringify(data.state || emptyState()),
        data.ownerId == null ? null : Number(data.ownerId),
        parentId,
        rootId,
        String(data.genreId || 'private'),
        data.discordThreadId || null,
        data.discordMessageId || null,
      ]
    );
    let memo = this.rowToMemo(rows[0]);
    if (parentId == null && rows[0].root_id == null) {
      await this.getPool().query('UPDATE public.memos_v2 SET root_id=$1 WHERE id=$1', [memo.id]);
      memo = { ...memo, rootId: memo.id };
    }
    if (parentId == null) {
      await this.prune(memo.ownerId == null ? undefined : memo.ownerId);
    }
    return (await this.get(memo.id)) || memo;
  }

  async update(id: number, patch: Partial<MemoRecord>, userId?: number) {
    const cur = await this.get(id, userId);
    if (!cur) return null;
    const m = { ...cur, ...patch, id: cur.id, ownerId: cur.ownerId };
    await this.getPool().query(
      `UPDATE public.memos_v2
       SET title=$1, body=$2, source=$3, drawing=$4, tables=$5,
           attachments=$6, ai_result=$7, state=$8, genre_id=$9,
           discord_thread_id=$10, discord_message_id=$11, updated_at=now()
       WHERE id=$12`,
      [
        m.title,
        m.body,
        m.source,
        m.drawing ? JSON.stringify(m.drawing) : null,
        m.table ? JSON.stringify(m.table) : null,
        JSON.stringify(m.attachments || []),
        m.aiResult ? JSON.stringify(m.aiResult) : null,
        JSON.stringify(m.state || {}),
        String(m.genreId || 'private'),
        m.discordThreadId || null,
        m.discordMessageId || null,
        cur.id,
      ]
    );
    return this.get(cur.id);
  }

  deleteFiles(memo: MemoRecord) {
    if (this.onDeleteFiles) this.onDeleteFiles(memo);
    if (this.attachmentsDir && memo.attachments?.length) {
      fs.rmSync(path.join(this.attachmentsDir, String(memo.id)), { recursive: true, force: true });
    }
  }

  async remove(id: number, userId?: number) {
    const m = await this.get(id, userId);
    if (!m) return false;
    const mine = await this.list(userId);
    const subIds = collectSubtreeIds(mine, m.id);
    for (const row of mine) {
      if (subIds.includes(row.id)) this.deleteFiles(row);
    }
    await this.getPool().query('DELETE FROM public.memos_v2 WHERE id = ANY($1::bigint[])', [
      subIds,
    ]);
    return true;
  }

  async prune(userId?: number | null) {
    const all = await this.list();
    const groups =
      userId !== undefined && userId !== null
        ? [Number(userId)]
        : [...new Set(all.map((r) => r.ownerId))];
    let removed = 0;
    for (const g of groups) {
      const mine = all.filter((r) => r.ownerId === g);
      const keep = g == null ? this.keepCache : await this.getKeep(g);
      const targets = pruneRootTargets(mine, keep);
      for (const t of targets) {
        await this.remove(t.id);
        removed++;
      }
    }
    return removed;
  }
}

// --- Singleton initialization for Next.js App Router ---
interface GlobalStoreState {
  store?: MemoStore;
  bootstrapAdmin?: UserRecord | null;
  initPromise?: Promise<void>;
  purgeTimerStarted?: boolean;
}

const g = globalThis as unknown as { __logMemoV2State?: GlobalStoreState };
if (!g.__logMemoV2State) g.__logMemoV2State = {};

export const ATTACH_DIR = path.join(process.cwd(), 'data', 'attachments');

export async function ensureStoreReady(): Promise<{
  store: MemoStore;
  bootstrapAdmin: UserRecord | null;
}> {
  const st = g.__logMemoV2State!;
  if (!st.initPromise) {
    st.initPromise = (async () => {
      fs.mkdirSync(ATTACH_DIR, { recursive: true });
      const mode = process.env.STORE || 'memory';
      const instance: MemoStore =
        mode === 'postgres'
          ? new PgStore({ attachmentsDir: ATTACH_DIR })
          : new MemoryStore({ attachmentsDir: ATTACH_DIR });
      await instance.init();

      const users = await instance.listUsers();
      const masterName = process.env.APP_USERNAME || 'admin';
      let admin: UserRecord | null = null;
      if (users.length === 0) {
        const pw = process.env.APP_PASSWORD || crypto.randomBytes(16).toString('hex');
        admin = await instance.createUser({
          username: masterName,
          passwordHash: hashPassword(pw),
          role: 'admin',
        });
      } else {
        admin =
          users.find((u) => u.username === masterName) ||
          users.find((u) => u.role === 'admin') ||
          users[0];
      }
      if (admin) {
        await instance.assignOrphanMemos(admin.id);
      }

      st.store = instance;
      st.bootstrapAdmin = admin;

      // Purge stale (>90 days) non-bootstrap accounts on startup and once per day
      try {
        const purged = await instance.purgeStaleUsers(admin ? admin.id : null);
        if (purged > 0) {
          console.log(`log-memo-v2-next: 90日未使用アカウントを ${purged} 件削除しました`);
        }
      } catch {
        // ignore startup purge errors
      }

      if (!st.purgeTimerStarted) {
        st.purgeTimerStarted = true;
        const timer = setInterval(async () => {
          try {
            const n = await instance.purgeStaleUsers(admin ? admin.id : null);
            if (n > 0) {
              console.log(`log-memo-v2-next: 90日未使用アカウントを ${n} 件削除しました`);
            }
          } catch {
            // ignore
          }
        }, 24 * 60 * 60 * 1000);
        timer.unref();
      }
    })();
  }
  await st.initPromise;
  return { store: st.store!, bootstrapAdmin: st.bootstrapAdmin || null };
}
