import { ALL_GENRE_ID, type MemoRecord, type MemoTreeNode } from './types';

/**
 * Build a forest of multi-level branching memo trees from a flat list of memos.
 * - Root memos are sorted newest-first (createdAt DESC, id DESC).
 * - Child/grandchild/branch memos under the same parent are sorted oldest-first
 *   (createdAt ASC, id ASC) so thread conversations read naturally top-to-bottom.
 * - Supports unlimited depth (parent -> child -> grandchild -> ...) and arbitrary branching.
 */
export function buildMemoTree(memos: MemoRecord[], genreFilter?: string | null): MemoTreeNode[] {
  const byId = new Map<number, MemoRecord>();
  for (const m of memos) byId.set(m.id, m);

  const childrenMap = new Map<number | null, MemoRecord[]>();
  for (const m of memos) {
    // If parent was deleted or missing, promote to root safely so no memo is ever lost
    const pid = m.parentId != null && byId.has(m.parentId) ? m.parentId : null;
    const list = childrenMap.get(pid) || [];
    list.push(m);
    childrenMap.set(pid, list);
  }

  // Sort roots newest-first; children oldest-first
  const roots = (childrenMap.get(null) || []).sort((a, b) => {
    const dt = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    return dt !== 0 ? dt : b.id - a.id;
  });

  const buildNode = (
    memo: MemoRecord,
    depth: number,
    branchIndex: number,
    siblingCount: number,
    parentPath: number[]
  ): MemoTreeNode => {
    const pathIds = [...parentPath, memo.id];
    const rawChildren = (childrenMap.get(memo.id) || []).sort((a, b) => {
      const dt = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return dt !== 0 ? dt : a.id - b.id;
    });
    const children = rawChildren.map((child, idx) =>
      buildNode(child, depth + 1, idx, rawChildren.length, pathIds)
    );
    const descendantCount = children.reduce((acc, c) => acc + 1 + c.descendantCount, 0);
    return {
      ...memo,
      depth,
      branchIndex,
      siblingCount,
      pathIds,
      descendantCount,
      children,
    };
  };

  const fullForest = roots.map((r, idx) => buildNode(r, 0, idx, roots.length, []));

  if (!genreFilter || genreFilter === ALL_GENRE_ID) {
    return fullForest;
  }

  // Include a root tree if the root OR any descendant matches the selected genre
  const matchesGenre = (node: MemoTreeNode): boolean =>
    node.genreId === genreFilter || node.children.some(matchesGenre);

  return fullForest.filter(matchesGenre);
}

/**
 * Collect ancestor chain from root down to the given memoId (inclusive).
 */
export function getAncestorChain(memos: MemoRecord[], memoId: number): MemoRecord[] {
  const byId = new Map<number, MemoRecord>();
  for (const m of memos) byId.set(m.id, m);

  const chain: MemoRecord[] = [];
  const seen = new Set<number>();
  let cur = byId.get(memoId) || null;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.unshift(cur);
    cur = cur.parentId != null ? byId.get(cur.parentId) || null : null;
  }
  return chain;
}

/**
 * Collect all descendant IDs of a memo (including itself) for subtree deletion.
 */
export function collectSubtreeIds(memos: MemoRecord[], targetId: number): number[] {
  const childrenMap = new Map<number, number[]>();
  for (const m of memos) {
    if (m.parentId != null) {
      const arr = childrenMap.get(m.parentId) || [];
      arr.push(m.id);
      childrenMap.set(m.parentId, arr);
    }
  }
  const result: number[] = [];
  const stack = [targetId];
  const seen = new Set<number>();
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(id);
    for (const childId of childrenMap.get(id) || []) {
      stack.push(childId);
    }
  }
  return result;
}

/**
 * Format a compact breadcrumb for Discord / UI showing parent -> child -> grandchild path.
 */
export function formatThreadBreadcrumb(chain: MemoRecord[]): string {
  if (chain.length <= 1) return '';
  return (
    '↳ ' +
    chain
      .slice(0, -1)
      .map((m, idx) => {
        const label = (m.title || m.body || `メモ#${m.id}`).replace(/\s+/g, ' ').slice(0, 16);
        return `${idx === 0 ? '親' : `L${idx}`}#${m.id}(${label})`;
      })
      .join(' › ')
  );
}
