import crypto from 'node:crypto';
import type { PublicUser, UserRecord } from './types';

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [scheme, saltHex, hashHex] = String(stored || '').split('$');
    if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), expected.length);
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function validUsername(name: string): boolean {
  return /^[A-Za-z0-9_.-]{3,32}$/.test(String(name || ''));
}

export function validPassword(pw: string): boolean {
  return typeof pw === 'string' && pw.length >= 8 && pw.length <= 200;
}

export function generatePassword(): string {
  return crypto.randomBytes(9).toString('base64url');
}

export function publicUser(u: UserRecord | null): PublicUser | null {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    role: u.role,
    disabled: Boolean(u.disabled),
    createdAt: u.createdAt || null,
    lastLoginAt: u.lastLoginAt || null,
    loginCount: u.loginCount || 0,
  };
}

export const STALE_DAYS = 90;
export const STALE_MS = STALE_DAYS * 24 * 60 * 60 * 1000;

export function staleRefTime(u: Pick<UserRecord, 'lastLoginAt' | 'createdAt'>): number {
  const t = new Date(u.lastLoginAt || u.createdAt || 0).getTime();
  return Number.isFinite(t) ? t : 0;
}

export function isStaleUser(
  u: Pick<UserRecord, 'id' | 'role' | 'lastLoginAt' | 'createdAt'> | null,
  nowMs = Date.now(),
  protectedId: number | null = null
): boolean {
  if (!u) return false;
  if (u.role === 'admin') return false;
  if (protectedId != null && Number(u.id) === Number(protectedId)) return false;
  return staleRefTime(u) <= nowMs - STALE_MS;
}

/**
 * Hierarchical user deletion permission:
 * - Master account (bootstrapAdmin / `admin`): can delete other admins and regular users (not self).
 * - Regular admin account (`role === 'admin'`): can delete regular users (`role === 'user'`) only.
 * - Regular user: cannot delete anyone.
 * - Nobody can delete self or the Master account.
 */
export function canDeleteUser(
  actor: Pick<UserRecord, 'id' | 'role'> | null,
  target: Pick<UserRecord, 'id' | 'role'> | null,
  masterId: number | null
): boolean {
  if (!actor || !target) return false;
  if (Number(actor.id) === Number(target.id)) return false;
  if (masterId != null && Number(target.id) === Number(masterId)) return false;
  if (actor.role !== 'admin') return false;
  const actorIsMaster = masterId != null && Number(actor.id) === Number(masterId);
  if (actorIsMaster) return true;
  return target.role === 'user';
}

