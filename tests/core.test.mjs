import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// Transpile TS libs to temp ESM modules using esbuild so Node can run unit tests directly
const tmpDir = '/tmp/log-memo-v2-next-test';
fs.rmSync(tmpDir, { recursive: true, force: true });
fs.mkdirSync(tmpDir, { recursive: true });

const esbuild = '/app/node_modules/.bin/esbuild';
const libFiles = ['types.ts', 'users.ts', 'csv.ts', 'ai.ts', 'tree.ts', 'flow.ts', 'store.ts'];
for (const f of libFiles) {
  execFileSync(esbuild, [
    path.join('/workspace/log-memo-v2-next/src/lib', f),
    '--format=esm',
    '--platform=node',
    `--outfile=${path.join(tmpDir, f.replace(/\.ts$/, '.mjs'))}`,
  ]);
}
// Rewrite relative imports in transpiled files to include .mjs extension
for (const f of libFiles) {
  const out = path.join(tmpDir, f.replace(/\.ts$/, '.mjs'));
  let code = fs.readFileSync(out, 'utf8');
  code = code.replace(/from\s+["'](\.\/[^"']+?)["']/g, (m, p) =>
    p.endsWith('.mjs') ? m : `from "${p}.mjs"`
  );
  fs.writeFileSync(out, code);
}

const { buildMemoTree, getAncestorChain, formatThreadBreadcrumb } = await import(
  path.join(tmpDir, 'tree.mjs')
);
const { runFlow, postToDiscord } = await import(path.join(tmpDir, 'flow.mjs'));
const { MemoryStore, DEFAULT_KEEP } = await import(path.join(tmpDir, 'store.mjs'));
const { hashPassword, verifyPassword, isStaleUser, canDeleteUser, STALE_MS } = await import(
  path.join(tmpDir, 'users.mjs')
);

test('multi-level branching memo tree (parent -> child -> grandchild + sibling branches)', async () => {
  const store = new MemoryStore();
  const root = await store.add({ ownerId: 1, genreId: 'work1', title: '親メモ', body: '開始' });
  const childA = await store.add({ ownerId: 1, parentId: root.id, genreId: 'work1', body: '子A' });
  const childB = await store.add({ ownerId: 1, parentId: root.id, genreId: 'work1', body: '子B(分岐)' });
  const grandA1 = await store.add({ ownerId: 1, parentId: childA.id, genreId: 'work1', body: '孫A1' });
  const otherRoot = await store.add({ ownerId: 1, genreId: 'private', title: '私用', body: '買い物' });

  const all = await store.list(1);
  const forestAll = buildMemoTree(all, 'all');
  assert.equal(forestAll.length, 2);

  const forestWork1 = buildMemoTree(all, 'work1');
  assert.equal(forestWork1.length, 1);
  const rNode = forestWork1[0];
  assert.equal(rNode.id, root.id);
  assert.equal(rNode.descendantCount, 3);
  assert.equal(rNode.children.length, 2);
  assert.equal(rNode.children[0].id, childA.id);
  assert.equal(rNode.children[0].siblingCount, 2);
  assert.equal(rNode.children[0].branchIndex, 0);
  assert.equal(rNode.children[1].id, childB.id);
  assert.equal(rNode.children[1].branchIndex, 1);
  assert.equal(rNode.children[0].children[0].id, grandA1.id);
  assert.equal(rNode.children[0].children[0].depth, 2);

  const chain = getAncestorChain(all, grandA1.id);
  assert.deepEqual(
    chain.map((m) => m.id),
    [root.id, childA.id, grandA1.id]
  );
  const crumb = formatThreadBreadcrumb(chain);
  assert.ok(crumb.includes(`親#${root.id}`));
  assert.ok(crumb.includes(`L1#${childA.id}`));

  // Subtree deletion removes childA and grandA1, leaving root and childB
  await store.remove(childA.id, 1);
  const remaining = await store.list(1);
  assert.equal(remaining.some((m) => m.id === childA.id), false);
  assert.equal(remaining.some((m) => m.id === grandA1.id), false);
  assert.equal(remaining.some((m) => m.id === childB.id), true);
  assert.equal(remaining.some((m) => m.id === otherRoot.id), true);
});

test('per-user genre customization & root-based pruning', async () => {
  const store = new MemoryStore();
  const def = await store.getGenres(1);
  assert.equal(def.length, 3);
  assert.equal(def[0].id, 'private');

  const updated = await store.setGenres(1, [
    ...def,
    { id: 'work3', name: 'ワーク3', icon: '🔧', color: 'amber', order: 3 },
  ]);
  assert.equal(updated.length, 4);

  // Set keep = 20 and add 20 roots + 10 child replies -> none of the 20 roots should be pruned
  await store.setKeep(20, 1);
  const roots = [];
  for (let i = 0; i < 20; i++) {
    roots.push(await store.add({ ownerId: 1, body: `root-${i}` }));
  }
  for (let j = 0; j < 10; j++) {
    await store.add({ ownerId: 1, parentId: roots[0].id, body: `reply-${j}` });
  }
  const all = await store.list(1);
  assert.equal(all.filter((m) => m.parentId == null).length, 20);
  assert.equal(all.length, 30);
});

test('Discord Forum thread creation and reply posting via thread_id', async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url: String(url), body: init.body });
    return {
      ok: true,
      status: 200,
      json: async () => ({ id: 'msg_100', channel_id: 'thread_999' }),
    };
  };

  // Root memo creates forum thread
  const res1 = await postToDiscord(
    'https://discord.com/api/webhooks/1/abc',
    '親メモ本文',
    [],
    { threadName: '[ワーク1] 親メモ', channelMode: 'forum', autoCreateThread: true },
    fakeFetch
  );
  assert.equal(res1.threadId, 'thread_999');
  assert.equal(res1.messageId, 'msg_100');
  assert.ok(calls[0].url.includes('wait=true'));
  assert.ok(JSON.parse(calls[0].body).thread_name === '[ワーク1] 親メモ');

  // Child reply posts into thread_999
  const res2 = await postToDiscord(
    'https://discord.com/api/webhooks/1/abc',
    '↳ 親#1\n子メモ本文',
    [],
    { threadId: 'thread_999', channelMode: 'forum', autoCreateThread: false },
    fakeFetch
  );
  assert.equal(res2.threadId, 'thread_999');
  assert.ok(calls[1].url.includes('thread_id=thread_999'));
});

test('runFlow creates Discord thread, runs AI, and posts AI result to same thread', async () => {
  const store = new MemoryStore();
  const memo = await store.add({ ownerId: 1, genreId: 'work1', title: '点検', body: '足場確認' });
  const postedThreads = [];

  await runFlow(
    memo,
    {
      webhookUrl: 'https://discord.com/api/webhooks/1/abc',
      aiProvider: 'gemini',
      aiKey: 'dummy-key',
      genreLabel: '💼 ワーク1',
      discordAutoThread: true,
    },
    {
      postDiscord: async (_url, content, _files, dOpts) => {
        postedThreads.push({ content, threadId: dOpts.threadId, threadName: dOpts.threadName });
        return { messageId: 'm1', channelId: 'th_777', threadId: dOpts.threadId || 'th_777' };
      },
      organize: async () => ({
        summary: '足場点検完了',
        bullets: ['手すりOK'],
        tags: ['足場'],
        hazards: ['開口部から墜落する'],
      }),
      save: async (m) => {
        await store.update(memo.id, { state: m.state, aiResult: m.aiResult, discordThreadId: m.discordThreadId }, 1);
      },
    }
  );

  const saved = await store.get(memo.id, 1);
  assert.equal(saved.discordThreadId, 'th_777');
  assert.equal(saved.aiResult.summary, '足場点検完了');
  assert.equal(postedThreads.length, 2);
  assert.equal(postedThreads[0].threadId, null);
  assert.ok(postedThreads[0].threadName.includes('点検'));
  assert.equal(postedThreads[1].threadId, 'th_777');
});

test('auth password hashing and 90-day stale user check (all admin accounts exempt)', async () => {
  const h = hashPassword('MySecretPass123');
  assert.equal(verifyPassword('MySecretPass123', h), true);
  assert.equal(verifyPassword('WrongPass', h), false);

  const oldDate = new Date(Date.now() - STALE_MS - 1000).toISOString();
  // Regular user older than 90 days -> stale
  assert.equal(
    isStaleUser({ id: 2, role: 'user', lastLoginAt: oldDate, createdAt: oldDate }, Date.now(), 1),
    true
  );
  // Bootstrap admin -> exempt
  assert.equal(
    isStaleUser({ id: 1, role: 'admin', lastLoginAt: oldDate, createdAt: oldDate }, Date.now(), 1),
    false
  );
  // Additional admin account created later (id=3 != protectedId=1) -> ALSO exempt!
  assert.equal(
    isStaleUser({ id: 3, role: 'admin', lastLoginAt: oldDate, createdAt: oldDate }, Date.now(), 1),
    false
  );

  // Verify purgeStaleUsers keeps all admin accounts and removes only stale regular users
  const store = new MemoryStore();
  const a1 = await store.createUser({ username: 'admin', passwordHash: h, role: 'admin' });
  const a2 = await store.createUser({ username: 'admin2', passwordHash: h, role: 'admin' });
  const u1 = await store.createUser({ username: 'guest', passwordHash: h, role: 'user' });
  a1.createdAt = oldDate;
  a2.createdAt = oldDate;
  u1.createdAt = oldDate;
  const purged = await store.purgeStaleUsers(a1.id, Date.now());
  assert.equal(purged, 1);
  const remain = (await store.listUsers()).map((u) => u.username);
  assert.deepEqual(remain, ['admin', 'admin2']);
});

test('hierarchical user deletion permissions (Master > Admin > User) and full subtree cleanup', async () => {
  const master = { id: 1, role: 'admin' };
  const adminA = { id: 2, role: 'admin' };
  const adminB = { id: 3, role: 'admin' };
  const regular = { id: 4, role: 'user' };

  // Master can delete other admins and regular users, never self
  assert.equal(canDeleteUser(master, adminA, master.id), true);
  assert.equal(canDeleteUser(master, regular, master.id), true);
  assert.equal(canDeleteUser(master, master, master.id), false);

  // Regular admin can delete regular users ONLY (cannot delete master, other admins, or self)
  assert.equal(canDeleteUser(adminA, regular, master.id), true);
  assert.equal(canDeleteUser(adminA, adminB, master.id), false);
  assert.equal(canDeleteUser(adminA, master, master.id), false);
  assert.equal(canDeleteUser(adminA, adminA, master.id), false);

  // Regular user cannot delete anyone
  assert.equal(canDeleteUser(regular, adminA, master.id), false);
  assert.equal(canDeleteUser(regular, master, master.id), false);
  assert.equal(canDeleteUser(regular, regular, master.id), false);

  // Deleting a user removes all their memos as well
  const store = new MemoryStore();
  const h = hashPassword('MySecretPass123');
  const u = await store.createUser({ username: 'tempuser', passwordHash: h, role: 'user' });
  await store.add({ ownerId: u.id, body: 'to be deleted' });
  assert.equal((await store.list(u.id)).length, 1);
  assert.equal(await store.deleteUser(u.id), true);
  assert.equal(await store.getUserById(u.id), null);
  assert.equal((await store.list(u.id)).length, 0);
});
