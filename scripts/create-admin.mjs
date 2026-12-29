#!/usr/bin/env node
// VPS から管理者アカウント（90日自動削除対象外）を直接作成・昇格するスクリプト
// 使い方: node scripts/create-admin.mjs <username> [password]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';

const envPath = path.join(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}

const username = String(process.argv[2] || '').trim();
const rawPassword = process.argv[3] || crypto.randomBytes(9).toString('base64url');

if (!/^[A-Za-z0-9_.-]{3,32}$/.test(username)) {
  console.error('使い方: node scripts/create-admin.mjs <username(半角英数字3〜32文字)> [password(8文字以上)]');
  process.exit(1);
}
if (rawPassword.length < 8) {
  console.error('パスワードは8文字以上にしてください。');
  process.exit(1);
}

const salt = crypto.randomBytes(16);
const hash = crypto.scryptSync(rawPassword, salt, 64);
const passwordHash = `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || undefined,
  host: process.env.PGHOST || '127.0.0.1',
  port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || 'log_memo_v2',
  user: process.env.PGUSER || 'log_memo_v2',
  password: process.env.PGPASSWORD || undefined,
});

try {
  const { rows } = await pool.query('SELECT id FROM public.users_v2 WHERE username=$1', [username]);
  if (rows[0]) {
    await pool.query(
      "UPDATE public.users_v2 SET role='admin', disabled=false, password_hash=$1 WHERE id=$2",
      [passwordHash, rows[0].id]
    );
    console.log(`✅ 既存ユーザー '${username}' を管理者（90日自動削除対象外）に更新しました。`);
  } else {
    await pool.query(
      "INSERT INTO public.users_v2 (username, password_hash, role, disabled) VALUES ($1,$2,'admin',false)",
      [username, passwordHash]
    );
    console.log(`✅ 管理者アカウント '${username}'（90日自動削除対象外）を作成しました。`);
  }
  if (!process.argv[3]) {
    console.log(`🔑 生成パスワード（この1回のみ表示）: ${rawPassword}`);
  }
} finally {
  await pool.end();
}
