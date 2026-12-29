import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { ensureStoreReady } from './store';
import type { UserRecord } from './types';

export const SESSION_COOKIE_NAME = 'log_memo_v2_session';
const SESSION_DAYS = Number(process.env.SESSION_DAYS || 30);
const LOGIN_MAX_FAILURES = 10;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

export function isSelfRegisterEnabled(): boolean {
  return process.env.SELF_REGISTER !== '0';
}

function getSigningKey(): string {
  const secret = process.env.SESSION_SECRET || '';
  if (secret) return secret;
  const pw = process.env.APP_PASSWORD || '';
  const apiKey = process.env.LOG_MEMO_V2_API_KEY || '';
  return crypto.createHash('sha256').update(`log-memo-v2:${pw}:${apiKey}`).digest('hex');
}

function signSession(payload: string): string {
  return crypto.createHmac('sha256', getSigningKey()).update(payload).digest('hex');
}

export function createSessionToken(userId: number): { token: string; maxAge: number } {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  const exp = Date.now() + maxAge * 1000;
  const payload = `${userId}.${exp}`;
  return { token: `${payload}.${signSession(payload)}`, maxAge };
}

export function verifySessionToken(raw: string | undefined | null): { userId: number; exp: number } | null {
  if (!raw) return null;
  const m = String(raw).match(/^(\d+)\.(\d+)\.([0-9a-f]{64})$/);
  if (!m) return null;
  const userId = Number(m[1]);
  const exp = Number(m[2]);
  if (!Number.isFinite(exp) || exp < Date.now()) return null;
  const a = Buffer.from(m[3]);
  const b = Buffer.from(signSession(`${userId}.${exp}`));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { userId, exp };
}

function apiKeyAuthed(req: NextRequest): boolean {
  const apiKey = process.env.LOG_MEMO_V2_API_KEY || '';
  if (!apiKey) return false;
  const a = Buffer.from(String(req.headers.get('x-api-key') || ''));
  const b = Buffer.from(apiKey);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Per-user login failure lockout
const loginFailures = new Map<string, number[]>();

export function isLoginLocked(ip: string, username: string): boolean {
  const key = `${ip}:${username}`;
  const now = Date.now();
  const arr = (loginFailures.get(key) || []).filter((t) => now - t < LOGIN_LOCKOUT_MS);
  loginFailures.set(key, arr);
  return arr.length >= LOGIN_MAX_FAILURES;
}

export function noteLoginFailure(ip: string, username: string): void {
  const key = `${ip}:${username}`;
  const arr = loginFailures.get(key) || [];
  arr.push(Date.now());
  loginFailures.set(key, arr);
}

export function clearLoginFailures(ip: string, username: string): void {
  loginFailures.delete(`${ip}:${username}`);
}

export function getClientIp(req: NextRequest): string {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local'
  );
}

export async function getAuthUserFromRequest(req: NextRequest): Promise<UserRecord | null> {
  const { store, bootstrapAdmin } = await ensureStoreReady();
  if (process.env.ALLOW_NO_AUTH === '1') return bootstrapAdmin;

  const cookieVal = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const sess = verifySessionToken(cookieVal);
  if (sess) {
    const u = await store.getUserById(sess.userId);
    return u && !u.disabled ? u : null;
  }
  if (apiKeyAuthed(req)) return bootstrapAdmin;
  return null;
}

export async function getServerAuthUser(): Promise<UserRecord | null> {
  const { store, bootstrapAdmin } = await ensureStoreReady();
  if (process.env.ALLOW_NO_AUTH === '1') return bootstrapAdmin;

  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const sess = verifySessionToken(cookieVal);
  if (!sess) return null;
  const u = await store.getUserById(sess.userId);
  return u && !u.disabled ? u : null;
}
