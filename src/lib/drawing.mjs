// 描画JSON（写真編集・豆図簡易版 共通）の検証と保存・復元
export const OBJECT_TYPES = [
  'pin', 'arrow', 'balloon', 'leader', 'cloud', 'hatch', 'range', 'dimension',
  'text', 'stamp', 'node', 'edge', 'table', 'freehand', 'rect', 'ellipse', 'line',
];
export const NODE_KINDS = ['rect', 'circle', 'diamond'];
// 吹き出しの形。public/editor.js の BALLOON_SHAPES（[id, 表示名]）と id・並び順を一致させること
export const BALLOON_SHAPES = ['round', 'oval', 'moko', 'giza', 'think', 'heart', 'pentagon', 'hexagon', 'wave', 'burst', 'flower', 'drop', 'tall', 'blob', 'trapezoid', 'twin', 'square', 'bolt', 'star', 'sun', 'clover', 'gear', 'arrow', 'cloudwide', 'mokobig', 'gizabig', 'curvetail', 'double', 'wide', 'heartbig'];

// 形ごとに文字がはみ出さないよう、レイアウトの最大文字幅へ掛ける係数。
// ハートなど内接矩形が箱より小さい形ほど小さくする。public/editor.js に同じ表がある。
export const BALLOON_TEXT_SCALE = {
  round: 1, oval: 0.9, moko: 0.92, giza: 0.85, think: 0.9,
  heart: 0.6, pentagon: 0.85, hexagon: 0.88, wave: 0.92, burst: 0.78,
  flower: 0.88, drop: 0.72, tall: 0.7, blob: 0.88, trapezoid: 0.88, twin: 0.8,
  square: 1, bolt: 0.45, star: 0.55, sun: 0.5, clover: 0.7, gear: 0.78,
  arrow: 0.6, cloudwide: 0.85, mokobig: 0.9, gizabig: 0.8, curvetail: 0.95,
  double: 0.92, wide: 0.85, heartbig: 0.68,
};
export function balloonTextScale(shape) {
  return BALLOON_TEXT_SCALE[BALLOON_SHAPES.includes(shape) ? shape : 'round'];
}

// 三角のしっぽを描く形かどうか。think は小丸チェーン、heart/wave/burst/drop/twin と
// bolt/star/sun/arrow/heartbig はしっぽなし、curvetail は曲線のしっぽ（三角ではない）。
// public/editor.js に同じ判定がある。
export function balloonHasTail(shape) {
  const s = BALLOON_SHAPES.includes(shape) ? shape : 'round';
  return s !== 'think' && s !== 'heart' && s !== 'wave' && s !== 'burst' && s !== 'drop' && s !== 'twin'
    && s !== 'bolt' && s !== 'star' && s !== 'sun' && s !== 'arrow' && s !== 'heartbig' && s !== 'curvetail';
}

// しっぽの種類。curve=カーブ一体型（既定）、triangle=従来の三角、
// dots=小丸チェーン（think と同じ丸の連なりを全形で使う）、none=なし。
// balloonHasTail が true の形でのみ有効（think/drop/heart 等もともと
// しっぽを持たない形と、専用描画の curvetail では無効）。
// public/editor.js の BALLOON_TAILS と id・並び順を一致させること。
export const BALLOON_TAILS = ['curve', 'triangle', 'dots', 'none'];
export function balloonTailKind(tail) {
  return BALLOON_TAILS.includes(tail) ? tail : 'curve';
}
// 以下の3リストは public/parts.js のカタログ（LINE_STYLES / ARROW_STYLES /
// HATCH_PATTERNS）と id・並び順を一致させること。test/parts.test.mjs が一致を検証する。
export const ARROW_STYLES = [
  'none', 'arrow', 'arrow-open', 'thin', 'bold', 'dot', 'circle-open', 'square',
  'square-open', 'slash', 'bar', 'cross', 'reverse', 'double', 'diamond',
];
export const HATCH_PATTERNS = [
  'diag-up', 'diag-down', 'cross', 'grid', 'horizontal', 'vertical', 'dots',
  'dots-large', 'dots-dense', 'wave', 'brick', 'mesh', 'diag-dash', 'diag-double', 'zigzag',
];
export const LINE_STYLES = [
  'solid', 'dashed', 'dashed-long', 'dashed-short', 'dotted', 'dot-fine',
  'dash-dot', 'dash-dot-long', 'dash-dot-short', 'dash-two-dot', 'dash-two-dot-short',
  'dash-three-dot', 'dash-three-dot-short', 'long-short', 'short-long', 'wide-gap',
  'fine-dash', 'extra-long', 'center', 'phantom',
];

const num = (v, def = 0) => (Number.isFinite(Number(v)) ? Number(v) : def);

// 回転角（度）を -180〜180 に正規化する。public/editor.js に同じ計算がある。
export function normalizeRot(v) {
  let r = ((num(v) + 180) % 360 + 360) % 360 - 180;
  if (r === -180) r = 180; // -180 と 180 は同じ向き。表現は 180 に寄せる
  return r;
}

export function normalizeObject(o, seq = 0) {
  if (!o || typeof o !== 'object' || !OBJECT_TYPES.includes(o.type)) return null;
  const base = {
    id: String(o.id || `o${seq + 1}`),
    type: o.type,
    color: typeof o.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(o.color) ? o.color : '#e60012',
    width: o.width === 'medium' ? 'medium' : 'thin',
    lineStyle: LINE_STYLES.includes(o.lineStyle) ? o.lineStyle : 'solid',
    x: num(o.x), y: num(o.y), x2: num(o.x2), y2: num(o.y2),
    text: String(o.text ?? ''),
    rotation: num(o.rotation) || 0,
  };
  // 回転（度）。rot が正で、旧データの rotation も受け付ける。-180〜180 に正規化し、
  // rotation にも同じ値を入れて旧来の読み手と互換を保つ。rot のない旧データは 0。
  base.rot = normalizeRot(o.rot !== undefined ? o.rot : o.rotation);
  base.rotation = base.rot;
  // 塗りの色（線の色とは別。'transparent' は塗りなし。それ以外は #hex）
  if (typeof o.fill === 'string' && (o.fill === 'transparent' || /^#[0-9a-fA-F]{3,8}$/.test(o.fill))) base.fill = o.fill;
  // 文字の色
  if (typeof o.textColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(o.textColor)) base.textColor = o.textColor;
  if (o.type === 'pin') {
    base.number = Math.max(1, Math.floor(num(o.number, 1)));
    // ピンの大きさ（直径）。指定された場合だけ保持する（未指定の旧データには付けない）
    if (o.size !== undefined) base.size = Math.max(12, num(o.size, 30));
  }
  if (o.type === 'arrow' || o.type === 'leader' || o.type === 'range' || o.type === 'dimension' || o.type === 'line') {
    base.startStyle = ARROW_STYLES.includes(o.startStyle) ? o.startStyle : 'none';
    base.endStyle = ARROW_STYLES.includes(o.endStyle) ? o.endStyle : 'arrow';
  }
  if (o.type === 'hatch') base.pattern = HATCH_PATTERNS.includes(o.pattern) ? o.pattern : 'diag-up';
  if (o.type === 'node') {
    base.kind = NODE_KINDS.includes(o.kind) ? o.kind : 'rect';
    base.w = Math.max(20, num(o.w, 120)); base.h = Math.max(20, num(o.h, 56));
  }
  if (o.type === 'edge') {
    base.from = String(o.from || ''); base.to = String(o.to || '');
    base.label = String(o.label ?? '');
  }
  if (o.type === 'stamp') { base.stamp = String(o.stamp || 'OK'); base.size = Math.max(12, num(o.size, 28)); }
  if (o.type === 'text' || o.type === 'balloon') { base.size = Math.max(10, num(o.size, 18)); }
  if (o.type === 'balloon') {
    base.shape = BALLOON_SHAPES.includes(o.shape) ? o.shape : 'round';
    // しっぽの種類（curve/triangle/dots/none）。未指定・不正値は既定の curve
    base.tail = balloonTailKind(o.tail);
    // 箱幅の指定（自由リサイズ用）。任意で、最小60。未指定なら文字量から自動で決まる
    if (o.w !== undefined && Number.isFinite(Number(o.w))) base.w = Math.max(60, num(o.w));
  }
  if (o.type === 'rect' || o.type === 'ellipse') {
    base.w = Math.max(10, num(o.w, Math.abs(num(o.x2) - num(o.x)) || 120));
    base.h = Math.max(10, num(o.h, Math.abs(num(o.y2) - num(o.y)) || 80));
    base.x2 = base.x + base.w; base.y2 = base.y + base.h;
  }
  if (o.type === 'table') {
    base.w = Math.max(60, num(o.w, 320)); base.h = Math.max(40, num(o.h, 140));
    const rows = Array.isArray(o.cells)
      ? o.cells.map((row) => (Array.isArray(row) ? row.map((c) => String(c ?? '')) : []))
      : [['']];
    const cols = Math.max(1, ...rows.map((r) => r.length));
    base.cells = rows.map((r) => [...r, ...Array(cols - r.length).fill('')]);
    base.header = o.header === true;
    // 列幅（px）。列数に合わせて整え、不正な値は等幅に直す
    const def = base.w / cols;
    base.colWidths = Array.from({ length: cols }, (_, i) => {
      const v = Array.isArray(o.colWidths) ? num(o.colWidths[i], def) : def;
      return v >= 20 ? v : def;
    });
    base.name = String(o.name || '表');
  }
  if (o.type === 'freehand') {
    base.points = Array.isArray(o.points)
      ? o.points.filter((p) => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
          .map((p) => ({ x: num(p.x), y: num(p.y) }))
      : [];
  }
  if (Array.isArray(o.points) && o.type !== 'freehand') {
    base.points = o.points.filter((p) => p && Number.isFinite(Number(p.x))).map((p) => ({ x: num(p.x), y: num(p.y) }));
  }
  return base;
}

export function normalizeDrawing(d) {
  if (!d || typeof d !== 'object') return null;
  const kind = d.kind === 'photo' ? 'photo' : 'mamezu';
  const objects = (Array.isArray(d.objects) ? d.objects : [])
    .map((o, i) => normalizeObject(o, i)).filter(Boolean);
  return {
    kind,
    width: Math.max(100, num(d.width, 900)),
    height: Math.max(100, num(d.height, 640)),
    bgPhoto: typeof d.bgPhoto === 'string' ? d.bgPhoto : null,
    objects,
  };
}

export function serializeDrawing(d) {
  const n = normalizeDrawing(d);
  return n ? JSON.stringify(n) : null;
}

export function parseDrawing(json) {
  if (!json) return null;
  try { return normalizeDrawing(typeof json === 'string' ? JSON.parse(json) : json); }
  catch { return null; }
}

// 豆図（mamezu-mobile）との共通基準値。豆図の描画仕様に合わせた値で、
// public/editor.js 側にも同じ値を実装する（test/mamezu-style.test.mjs が一致を検証）。
// - LINE_WIDTH_PX: 豆図の既定線幅 3.5（DrawEl.strokeWidth 既定）。medium はその2倍。
// - ARROW_PER_WIDTH: 豆図の矢印マーカー（viewBox 10x10、markerWidth 6.5）に相当し、
//   矢の長さ = 線幅 × 6.5、矢の幅（全幅）も同じ（半幅 = 長さ/2）。
// - DIMENSION_LINE_WIDTH: 豆図の寸法線の線幅 2.5。補助線（ガイド）の半長は 14。
// - HATCH_LINE_WIDTH / HATCH_SPACING: 豆図ハッチのパターン線幅 1.4・間隔既定 14。
// - TABLE_LINE_WIDTH / TABLE_FONT_SIZE: 豆図の表の内罫 1.4・文字既定 14。
// - NODE_FONT_SIZE / NODE_RADIUS: 豆図ノードの文字既定 19・process の角丸半径 8。
// - LEADER_FONT_SIZE: 豆図引出線の文字既定 17。棚幅は max(70, 文字幅+16)。
// - DIMENSION_FONT_SIZE: 豆図寸法文字 15（太字・白抜きラベル）。
export const LINE_WIDTH_PX = { thin: 3.5, medium: 7 };
export const ARROW_PER_WIDTH = 6.5;
export const DIMENSION_LINE_WIDTH = 2.5;
export const DIMENSION_GUIDE_HALF = 14;
export const DIMENSION_FONT_SIZE = 15;
export const HATCH_LINE_WIDTH = 1.4;
export const HATCH_SPACING = 14;
export const TABLE_LINE_WIDTH = 1.4;
export const TABLE_FONT_SIZE = 14;
export const NODE_FONT_SIZE = 19;
export const NODE_RADIUS = 8;
export const LEADER_FONT_SIZE = 17;

// 雲マーク（リビジョンクラウド）の円弧列を返す。
// 矩形の周を時計回り（画面座標: 左上→右上→右下→左下）にたどり、各辺を arcLen 以下の
// 等しい区間に割り、各区間を「区間の中点を中心とする半円弧」でつなぐ。
// arcLen の既定 22 は豆図 cloudPath の step=22（弧の直径）に合わせたもの。
// 半円弧なので隣の弧と滑らかにつながり、角でも弧の端点が一致する。
// 各弧は startAngle から +π（canvas の anticlockwise=false）で外側に膨らむ。
export const CLOUD_ARC_LEN = 22;
export function cloudArcs(x, y, w, h, arcLen = CLOUD_ARC_LEN) {
  const W = Math.abs(w), H = Math.abs(h);
  const x0 = Math.min(x, x + w), y0 = Math.min(y, y + h);
  if (W === 0 || H === 0) return [];
  const corners = [
    [x0, y0], [x0 + W, y0], [x0 + W, y0 + H], [x0, y0 + H], [x0, y0],
  ];
  const arcs = [];
  for (let e = 0; e < 4; e++) {
    const [ax, ay] = corners[e];
    const [bx, by] = corners[e + 1];
    const L = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.round(L / arcLen));
    const step = L / n;
    for (let i = 0; i < n; i++) {
      const sx = ax + (bx - ax) * (i / n), sy = ay + (by - ay) * (i / n);
      const ex = ax + (bx - ax) * ((i + 1) / n), ey = ay + (by - ay) * ((i + 1) / n);
      const cx = (sx + ex) / 2, cy = (sy + ey) / 2;
      const startAngle = Math.atan2(sy - cy, sx - cx);
      arcs.push({ cx, cy, r: step / 2, startAngle, endAngle: startAngle + Math.PI, sx, sy, ex, ey });
    }
  }
  return arcs;
}

// ノード中心から目標点 (tx, ty) へ向けた半直線が、ノードの輪郭と交わる点を返す。
// 接続線を中心同士ではなく輪郭同士で結ぶために使う（線が文字に重ならない）。
// 四角: 辺との交点、丸（楕円）: 楕円周、ひし形: 菱形の辺との交点。
export function nodeBoundaryPoint(node, tx, ty) {
  const cx = node.x + (node.w || 0) / 2, cy = node.y + (node.h || 0) / 2;
  const dx = tx - cx, dy = ty - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const a = Math.max(1, (node.w || 0) / 2), b = Math.max(1, (node.h || 0) / 2);
  let t;
  if (node.kind === 'circle') {
    t = 1 / Math.sqrt((dx / a) ** 2 + (dy / b) ** 2);
  } else if (node.kind === 'diamond') {
    t = 1 / (Math.abs(dx) / a + Math.abs(dy) / b);
  } else {
    t = Math.min(
      dx !== 0 ? a / Math.abs(dx) : Infinity,
      dy !== 0 ? b / Math.abs(dy) : Infinity,
    );
  }
  return { x: cx + dx * t, y: cy + dy * t };
}

// 接続線の両端（両ノードの輪郭上の点）を返す
export function edgeEndpoints(drawing, edge) {
  const d = normalizeDrawing(drawing);
  if (!d) return null;
  const a = d.objects.find((o) => o.id === edge.from);
  const b = d.objects.find((o) => o.id === edge.to);
  if (!a || !b) return null;
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  return { from: nodeBoundaryPoint(a, bc.x, bc.y), to: nodeBoundaryPoint(b, ac.x, ac.y) };
}

// ノード2つを接続する edge を作る（重複接続は作らない）
export function connectNodes(drawing, fromId, toId, label = '') {
  const d = normalizeDrawing(drawing);
  if (!d || fromId === toId) return null;
  const ids = new Set(d.objects.filter((o) => o.type === 'node').map((o) => o.id));
  if (!ids.has(fromId) || !ids.has(toId)) return null;
  if (d.objects.some((o) => o.type === 'edge' && o.from === fromId && o.to === toId)) return d;
  d.objects.push(normalizeObject(
    { type: 'edge', from: fromId, to: toId, label, color: '#111111' }, d.objects.length));
  return d;
}

// 引出線の棚（水平部）の長さ。豆図 leaderPoints と同じ式:
// 棚幅 = max(70, 文字幅 + 16)。textWidth は描画側で実測した文字幅。
export function leaderShelfWidth(textWidth) {
  return Math.max(70, (Number(textWidth) || 0) + 16);
}

// 寸法文字の白抜きラベルの幅。豆図 dimension 描画と同じ式:
// max(40, 文字数 × 11 + 16)、ラベル高さは 21。
export function dimensionLabelWidth(text) {
  return Math.max(40, [...String(text ?? '')].length * 11 + 16);
}
export const DIMENSION_LABEL_HEIGHT = 21;

// 吹き出し（balloon）のレイアウト計算。
// text を measure（文字列→幅pxを返す関数）で実測し、\n での改行と
// maxTextWidth での自動折り返しで lines を作る。
// 行高は size*1.3、pad=10、最小幅60。public/editor.js に同じ計算がある。
// fixedWidth（60以上）を渡すと箱幅をその値に固定し、折り返し幅は fixedWidth-pad*2 になる
// （高さは行数から自動で決まる。吹き出しの自由リサイズ用）。
// textScale（0〜1）は形ごとの内接矩形に文字を収めるための係数で、折り返し幅へ掛ける。
export function balloonLayout(text, size, measure, maxTextWidth = 250, fixedWidth = 0, textScale = 1) {
  const s = Number.isFinite(Number(size)) && Number(size) > 0 ? Number(size) : 17;
  const lineHeight = s * 1.3;
  const pad = 10;
  const fixed = Number(fixedWidth) >= 60 ? Math.floor(Number(fixedWidth)) : 0;
  const scale = Number(textScale) > 0 && Number(textScale) <= 1 ? Number(textScale) : 1;
  const effMax = Math.max(10, (fixed ? Math.max(10, fixed - pad * 2) : maxTextWidth) * scale);
  const m = typeof measure === 'function' ? measure : (t) => String(t).length * s * 0.6;
  const src = String(text ?? '') || 'メモ';
  const lines = [];
  for (const para of src.split('\n')) {
    if (para === '') { lines.push(''); continue; }
    let cur = '';
    for (const ch of para) {
      if (cur && m(cur + ch) > effMax) { lines.push(cur); cur = ch; }
      else cur += ch;
    }
    lines.push(cur);
  }
  const textW = lines.reduce((mx, l) => Math.max(mx, m(l)), 0);
  const w = fixed || Math.max(60, Math.ceil(textW) + pad * 2);
  const h = Math.ceil(lines.length * lineHeight + pad * 2);
  return { lines, w, h, lineHeight, pad };
}

// 吹き出しのしっぽの付け根2点を返す。
// box は {x, y, w, h}（x,y は左上）。tip に最も近い辺の上に、tip の射影を中心として
// 付け根を取る。tip が箱の中にある場合は下辺中央にする。
// 付け根幅は箱の大きさに比例させず、上限 BALLOON_TAIL_MAX（28px）かつ辺の長さの
// 35% 以下に抑える（箱が大きくなっても細めで自然な三角になる）。
// public/editor.js に同じ計算がある。
export const BALLOON_TAIL_MAX = 28;
export function balloonTailBase(box, tip) {
  const { x, y, w, h } = box;
  const halfH = Math.max(2, Math.min(BALLOON_TAIL_MAX / 2, w * 0.175)); // 上下辺用（全幅 = min(28, w*0.35)）
  const halfV = Math.max(2, Math.min(BALLOON_TAIL_MAX / 2, h * 0.175)); // 左右辺用（全幅 = min(28, h*0.35)）
  const inside = tip.x > x && tip.x < x + w && tip.y > y && tip.y < y + h;
  if (inside) {
    const cx = x + w / 2;
    return [{ x: cx - halfH, y: y + h }, { x: cx + halfH, y: y + h }];
  }
  // tip を箱にクランプすると最も近い辺上の点になる
  const px = Math.min(Math.max(tip.x, x), x + w);
  const py = Math.min(Math.max(tip.y, y), y + h);
  if (px === x || px === x + w) {
    // 左右の辺: 付け根は縦方向に取る
    const by = Math.min(Math.max(py, y + halfV), y + h - halfV);
    return [{ x: px, y: by - halfV }, { x: px, y: by + halfV }];
  }
  const bx = Math.min(Math.max(px, x + halfH), x + w - halfH);
  return [{ x: bx - halfH, y: py }, { x: bx + halfH, y: py }];
}

// カーブ一体型しっぽのパス計算。付け根2点（balloonTailBase）から先端（tip）へ、
// 左右それぞれ1本の2次ベジェで結ぶ。制御点は「付け根中心から各付け根点への
// ベクトルを 0.45 倍に残しつつ、先端方向へ長さの 15% 進めた点」に置く。
// これにより、付け根では箱の辺の向きを残して滑らかに離れ、先端側では
// 2本の曲線がほぼ同じ向きで tip に収束する（断面幅は単調に細くなり、
// 先端は丸みを持って尖る）。水滴が伸びたような一体型のしっぽになる。
// 描画側は、箱の輪郭とこのパスを同じ fill で塗り、枠線は付け根の辺を
// またがないよう曲線だけを描く（付け根の境目に線を引かない）。
// public/editor.js に同じ計算がある。
export function balloonTailCurve(box, tip) {
  const { x, y, w, h } = box;
  const t = tip && Number.isFinite(tip.x) && Number.isFinite(tip.y)
    ? { x: tip.x, y: tip.y }
    : { x: x + w / 2, y: y + h + 44 };
  const base = balloonTailBase(box, t);
  const bc = { x: (base[0].x + base[1].x) / 2, y: (base[0].y + base[1].y) / 2 };
  const dx = t.x - bc.x, dy = t.y - bc.y;
  const len = Math.hypot(dx, dy) || 1;
  const dir = { x: dx / len, y: dy / len };
  const fwd = len * 0.15; // 先端方向への進み（付け根と先端の間に制御点を置く）
  const lat = 0.45;       // 付け根の開きの残し具合
  const ctrl = (b) => ({
    x: bc.x + (b.x - bc.x) * lat + dir.x * fwd,
    y: bc.y + (b.y - bc.y) * lat + dir.y * fwd,
  });
  return { base, ctrl1: ctrl(base[0]), ctrl2: ctrl(base[1]), tip: t };
}

// もこもこ（楕円周を半円弧でつないだ雲形）の弧列。moko と think で共用する。
// arcLen は弧の目標の長さ（直径相当）、minN/maxN は弧の数の範囲。
// flower は大きめの弧を 8〜10 枚に絞って花びら状にする。
function mokoArcs(cx, cy, rx, ry, arcLen = BALLOON_ARC_LEN, minN = 6, maxN = Infinity) {
  // 楕円周を細かくサンプルし、弧長がほぼ等しくなる境界点を取る
  const STEPS = 720;
  const pts = [];
  for (let i = 0; i <= STEPS; i++) {
    const a = -Math.PI / 2 + (i / STEPS) * Math.PI * 2;
    pts.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
  }
  const cum = [0];
  for (let i = 1; i <= STEPS; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  }
  const total = cum[STEPS];
  const n = Math.min(maxN, Math.max(minN, Math.round(total / arcLen)));
  const bounds = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const t = (total * k) / n;
    while (j < STEPS && cum[j] < t) j++;
    bounds.push(pts[j]);
  }
  const arcs = [];
  for (let i = 0; i < n; i++) {
    const p0 = bounds[i], p1 = bounds[(i + 1) % n];
    const acx = (p0.x + p1.x) / 2, acy = (p0.y + p1.y) / 2;
    const r = Math.hypot(p1.x - p0.x, p1.y - p0.y) / 2;
    const a0 = Math.atan2(p0.y - acy, p0.x - acx);
    arcs.push({ cx: acx, cy: acy, r, a0, a1: a0 + Math.PI });
  }
  return arcs;
}

// 思考吹き出しの小丸チェーン: 箱の輪郭（中心から tip 方向の楕円周上の点）から
// tip へ向けて、だんだん小さくなる丸を3個並べる。tip 省略時は箱の下方向にする。
function thinkChain(box, tip) {
  const { x, y, w, h } = box;
  const cx = x + w / 2, cy = y + h / 2, rx = w / 2, ry = h / 2;
  const t = tip && Number.isFinite(tip.x) && Number.isFinite(tip.y) ? tip : { x: cx, y: y + h + 44 };
  let dx = t.x - cx, dy = t.y - cy;
  let dist = Math.hypot(dx, dy);
  if (dist < 1) { dx = 0; dy = 1; dist = 1; }
  const ux = dx / dist, uy = dy / dist;
  const s = 1 / Math.sqrt((ux / rx) ** 2 + (uy / ry) ** 2);
  const start = { x: cx + ux * s, y: cy + uy * s };
  const r0 = Math.max(5, Math.min(14, Math.min(w, h) * 0.1));
  const fr = [0.3, 0.58, 0.84], rf = [1, 0.68, 0.42];
  const chain = [];
  for (let i = 0; i < 3; i++) {
    chain.push({
      cx: start.x + (t.x - start.x) * fr[i],
      cy: start.y + (t.y - start.y) * fr[i],
      r: Math.max(2.5, r0 * rf[i]),
    });
  }
  return chain;
}

// しっぽ種別 dots（丸チェーン）の丸列。think のチェーンと同じ計算で、
// しっぽ対応の全形で使える（箱の輪郭から tip へ小さくなる丸を3個並べる）。
export function balloonTailDots(box, tip) {
  return thinkChain(box, tip);
}

// ハートの輪郭（ベジェ曲線のセグメント列）。下の尖りから左辺→左の膨らみ→
// 上のくぼみ→右の膨らみ→右辺→尖りに戻る、左右対称の4本の3次ベジェで描く。
// big（heartbig）は膨らみを大きく、くぼみを浅くした幅広版。
function heartSegments(box, big = false) {
  const { x, y, w, h } = box;
  const cx = x + w / 2;
  const B = { x: cx, y: y + h };              // 下の尖り
  const L = { x, y: y + h * (big ? 0.4 : 0.34) };           // 左端
  const N = { x: cx, y: y + h * (big ? 0.24 : 0.3) };       // 上のくぼみ
  const R = { x: x + w, y: y + h * (big ? 0.4 : 0.34) };    // 右端
  return [
    { t: 'M', x: B.x, y: B.y },
    { t: 'C', x1: x + w * (big ? 0.02 : 0.08), y1: y + h * (big ? 0.78 : 0.72), x2: x, y2: y + h * (big ? 0.6 : 0.55), x: L.x, y: L.y },
    { t: 'C', x1: x, y1: y + h * (big ? 0.02 : 0.06), x2: cx - w * (big ? 0.3 : 0.22), y2: y + h * (big ? 0 : 0.02), x: N.x, y: N.y },
    { t: 'C', x1: cx + w * (big ? 0.3 : 0.22), y1: y + h * (big ? 0 : 0.02), x2: x + w, y2: y + h * (big ? 0.02 : 0.06), x: R.x, y: R.y },
    { t: 'C', x1: x + w, y1: y + h * (big ? 0.6 : 0.55), x2: x + w * (big ? 0.98 : 0.92), y2: y + h * (big ? 0.78 : 0.72), x: B.x, y: B.y },
  ];
}

// しずくの輪郭（ベジェ曲線のセグメント列）。上が丸く下がとがる涙型。
// 下の尖りから右辺→丸い上部→左辺→尖りに戻る、左右対称の4本の3次ベジェで描く。
function dropSegments(box) {
  const { x, y, w, h } = box;
  const cx = x + w / 2;
  const B = { x: cx, y: y + h };              // 下の尖り
  const R = { x: x + w, y: y + h * 0.45 };    // 右端
  const T = { x: cx, y };                     // 上の頂点
  const L = { x, y: y + h * 0.45 };           // 左端
  return [
    { t: 'M', x: B.x, y: B.y },
    { t: 'C', x1: x + w * 0.75, y1: y + h * 0.8, x2: x + w, y2: y + h * 0.68, x: R.x, y: R.y },
    { t: 'C', x1: x + w, y1: y + h * 0.18, x2: cx + w * 0.2, y2: y, x: T.x, y: T.y },
    { t: 'C', x1: cx - w * 0.2, y1: y, x2: x, y2: y + h * 0.18, x: L.x, y: L.y },
    { t: 'C', x1: x, y1: y + h * 0.68, x2: x + w * 0.25, y2: y + h * 0.8, x: B.x, y: B.y },
  ];
}

// ふたつ丸（大小2円の union）の外側の弧を返す。2円の交点で弧同士がつながり、
// そのまま続けて描くと union の閉じた輪郭になる（内側の弧は含まない）。
function twinOutline(box) {
  const { x, y, w, h } = box;
  const cx = x + w / 2, cy = y + h / 2, u = Math.min(w, h);
  const c1 = { cx: cx - u * 0.28, cy: cy + u * 0.1, r: u * 0.46 };
  const c2 = { cx: cx + u * 0.3, cy: cy - u * 0.16, r: u * 0.34 };
  const dx = c2.cx - c1.cx, dy = c2.cy - c1.cy;
  const d = Math.hypot(dx, dy);
  const th = Math.atan2(dy, dx);
  const a1 = Math.acos(Math.min(1, Math.max(-1, (d * d + c1.r * c1.r - c2.r * c2.r) / (2 * d * c1.r))));
  const a2 = Math.acos(Math.min(1, Math.max(-1, (d * d + c2.r * c2.r - c1.r * c1.r) / (2 * d * c2.r))));
  const arcs = [
    { cx: c1.cx, cy: c1.cy, r: c1.r, a0: th + a1, a1: th - a1 + Math.PI * 2 },
    { cx: c2.cx, cy: c2.cy, r: c2.r, a0: th + Math.PI + a2, a1: th + Math.PI - a2 + Math.PI * 2 },
  ];
  return { kind: 'arcs', arcs, circles: [c1, c2] };
}

// 複数の円の union の外側の弧を返す（clover 用）。各円について、他の円に隠れる
// 角度区間（交点のなす角）を求め、その補区間が外側の弧になる。弧は交点で
// つながるよう端点一致で並べ替えるので、そのまま続けて描くと閉じた輪郭になる。
function unionArcs(circles) {
  const TAU = Math.PI * 2;
  const arcs = [];
  circles.forEach((c, i) => {
    const covered = [];
    let swallowed = false;
    circles.forEach((o, j) => {
      if (i === j) return;
      const dx = o.cx - c.cx, dy = o.cy - c.cy;
      const d = Math.hypot(dx, dy);
      if (d + c.r <= o.r) { swallowed = true; return; } // 丸ごと他の円の中
      if (d >= c.r + o.r || d + o.r <= c.r) return; // 重ならない／他の円が内側
      const th = Math.atan2(dy, dx);
      const al = Math.acos(Math.min(1, Math.max(-1, (d * d + c.r * c.r - o.r * o.r) / (2 * d * c.r))));
      covered.push([th - al, th + al]);
    });
    if (swallowed) return;
    if (!covered.length) {
      arcs.push({ cx: c.cx, cy: c.cy, r: c.r, a0: -Math.PI / 2, a1: Math.PI * 1.5 });
      return;
    }
    // 区間を [0, 2π) 起点にそろえて重なりをマージし、補区間を外側の弧とする
    const norm = covered.map(([s, e]) => {
      const ns = ((s % TAU) + TAU) % TAU;
      return [ns, ns + (e - s)];
    }).sort((p, q) => p[0] - q[0]);
    const merged = [];
    for (const [s, e] of norm) {
      const last = merged[merged.length - 1];
      if (last && s <= last[1]) last[1] = Math.max(last[1], e);
      else merged.push([s, e]);
    }
    for (let k = 0; k < merged.length; k++) {
      const a0 = merged[k][1];
      const a1 = k + 1 < merged.length ? merged[k + 1][0] : merged[0][0] + TAU;
      if (a1 - a0 > 1e-9) arcs.push({ cx: c.cx, cy: c.cy, r: c.r, a0, a1 });
    }
  });
  // 交点（端点一致）でつながる順に並べ替える
  const pt = (a, ang) => ({ x: a.cx + a.r * Math.cos(ang), y: a.cy + a.r * Math.sin(ang) });
  const ordered = [];
  if (arcs.length) {
    ordered.push(arcs[0]);
    const rest = arcs.slice(1);
    while (rest.length) {
      const e = pt(ordered[ordered.length - 1], ordered[ordered.length - 1].a1);
      const idx = rest.findIndex((a) => Math.hypot(pt(a, a.a0).x - e.x, pt(a, a.a0).y - e.y) < 1e-6);
      if (idx < 0) { ordered.push(...rest); break; }
      ordered.push(rest.splice(idx, 1)[0]);
    }
  }
  return ordered;
}

// クローバー（4つの同径円の union）の輪郭。円は中心の四隅に置く。
function cloverOutline(box) {
  const { x, y, w, h } = box;
  const cx = x + w / 2, cy = y + h / 2, u = Math.min(w, h);
  const off = u * 0.24, r = u * 0.4;
  const circles = [
    { cx: cx - off, cy: cy - off, r }, { cx: cx + off, cy: cy - off, r },
    { cx: cx + off, cy: cy + off, r }, { cx: cx - off, cy: cy + off, r },
  ];
  return { kind: 'arcs', arcs: unionArcs(circles), circles };
}

// カーブしっぽ（curvetail）の輪郭。箱は角丸で、しっぽは付け根2点から tip へ
// 2次ベジェで曲がりながら細くなる形にする。制御点は付け根中心→tip の中点を
// 垂直方向に距離の30%ずらした点（両側の曲線で共用し、葉形に細らせる）。
function curvetailOutline(box, tip) {
  const { x, y, w, h } = box;
  const cx = x + w / 2;
  const t = tip && Number.isFinite(tip.x) && Number.isFinite(tip.y) ? tip : { x: cx, y: y + h + 44 };
  const base = balloonTailBase(box, t);
  const bc = { x: (base[0].x + base[1].x) / 2, y: (base[0].y + base[1].y) / 2 };
  const vx = t.x - bc.x, vy = t.y - bc.y;
  const len = Math.hypot(vx, vy) || 1;
  const ctrl = {
    x: (bc.x + t.x) / 2 + (-vy / len) * len * 0.3,
    y: (bc.y + t.y) / 2 + (vx / len) * len * 0.3,
  };
  return {
    kind: 'curvetail', x, y, w, h,
    r: Math.min(NODE_RADIUS, w / 2, h / 2),
    tail: { base, ctrl, tip: { x: t.x, y: t.y } },
  };
}

// 吹き出しの輪郭を shape ごとに返す。box は {x, y, w, h}（x,y は左上）で、
// balloonLayout が決めた箱の矩形が基準（文字レイアウト・当たり判定は shape によらず共通）。
// - round:    { kind: 'roundRect', x, y, w, h, r }（角丸）
// - oval:     { kind: 'ellipse', cx, cy, rx, ry }（楕円）
// - moko:     { kind: 'arcs', arcs: [{cx, cy, r, a0, a1}] }（楕円周を弧長ほぼ均等に割り、
//             各区間を半円弧で外側に膨らませる。弧は a0→a0+π で隣とつながり閉じる）
// - giza:     { kind: 'polygon', points }（楕円周上に外側1.18倍・内側0.88倍の点を交互に置く星型）
// - think:    { kind: 'arcs', arcs, chain: [{cx, cy, r}] }（本体は moko と同じ雲形、
//             しっぽの代わりに tip 方向へ小さくなる小丸チェーン。tip は第3引数）
// - heart:    { kind: 'path', segments, closed: true }（ベジェ曲線のハート。しっぽなし）
// - pentagon: { kind: 'polygon', points }（下に頂点を持つ五角形。しっぽ対応）
// - hexagon:  { kind: 'polygon', points }（上下に頂点を持つ六角形。しっぽ対応）
// - wave:     { kind: 'polygon', points }（楕円周を正弦波で半径変調したなみなみ。しっぽなし）
// - burst:    { kind: 'polygon', points }（giza より細かい24本トゲの星型。しっぽなし）
// - flower:   { kind: 'arcs', arcs }（moko より大きく少ない弧 8〜10枚の花形。しっぽ対応）
// - drop:     { kind: 'path', segments, closed: true }（ベジェのしずく形。しっぽなし）
// - tall:     { kind: 'ellipse', cx, cy, rx, ry }（幅を絞った縦長楕円。しっぽ対応）
// - blob:     { kind: 'polygon', points }（半径を決定論的に変調した有機的な丸。しっぽ対応）
// - trapezoid:{ kind: 'polygon', points }（上辺の短い台形。しっぽ対応）
// - twin:     { kind: 'arcs', arcs, circles }（大小2円の union 輪郭。しっぽなし）
// - square:   { kind: 'rect', x, y, w, h }（角丸なしの長方形。しっぽ対応）
// - bolt:     { kind: 'polygon', points }（稲妻シルエット。しっぽなし）
// - star:     { kind: 'polygon', points }（5点星。しっぽなし）
// - sun:      { kind: 'sun', cx, cy, r, rays }（円＋外側の放射線。塗りは円のみ。しっぽなし）
// - clover:   { kind: 'arcs', arcs, circles }（4円の union の四つ葉。しっぽ対応）
// - gear:     { kind: 'polygon', points }（歯8枚の歯車。しっぽ対応）
// - arrow:    { kind: 'polygon', points }（右向き矢印そのもの。しっぽなし）
// - cloudwide:{ kind: 'arcs', arcs }（縦を絞った横長の雲。しっぽ対応）
// - mokobig:  { kind: 'arcs', arcs }（弧の直径が大きいもこもこ。しっぽ対応）
// - gizabig:  { kind: 'polygon', points }（トゲ8本の大きなギザギザ。しっぽ対応）
// - curvetail:{ kind: 'curvetail', x, y, w, h, r, tail }（角丸＋曲線のしっぽ）
// - double:   { kind: 'double', x, y, w, h, r, inset }（角丸の二重枠。しっぽ対応）
// - wide:     { kind: 'ellipse', cx, cy, rx, ry }（縦を絞った横長楕円。しっぽ対応）
// - heartbig: { kind: 'path', segments, closed: true }（幅広ハート。しっぽなし）
// public/editor.js に同じ計算がある。
export const BALLOON_ARC_LEN = 22; // 豆図の雲マークの弧（直径22）に合わせた
export const FLOWER_ARC_LEN = 60;
export const MOKOBIG_ARC_LEN = 48;
export const GIZA_SPIKES = 14;
export const GIZABIG_SPIKES = 8;
export const BURST_SPIKES = 24;
export const WAVE_COUNT = 16;
export const SUN_RAYS = 12;
export const GEAR_TEETH = 8;
export const DOUBLE_INSET = 5;
export function balloonOutline(shape, box, tip) {
  const { x, y, w, h } = box;
  const s = BALLOON_SHAPES.includes(shape) ? shape : 'round';
  const cx = x + w / 2, cy = y + h / 2, rx = w / 2, ry = h / 2;
  if (s === 'oval') return { kind: 'ellipse', cx, cy, rx, ry };
  if (s === 'giza' || s === 'burst' || s === 'gizabig') {
    const spikes = s === 'burst' ? BURST_SPIKES : s === 'gizabig' ? GIZABIG_SPIKES : GIZA_SPIKES;
    const outer = s === 'burst' ? 1.22 : s === 'gizabig' ? 1.25 : 1.18;
    const inner = s === 'gizabig' ? 0.8 : s === 'burst' ? 0.8 : 0.88;
    const points = [];
    for (let i = 0; i < spikes * 2; i++) {
      const a = -Math.PI / 2 + (i / (spikes * 2)) * Math.PI * 2;
      const f = i % 2 === 0 ? outer : inner;
      points.push({ x: cx + rx * f * Math.cos(a), y: cy + ry * f * Math.sin(a) });
    }
    return { kind: 'polygon', points };
  }
  if (s === 'moko') return { kind: 'arcs', arcs: mokoArcs(cx, cy, rx, ry) };
  if (s === 'think') return { kind: 'arcs', arcs: mokoArcs(cx, cy, rx, ry), chain: thinkChain(box, tip) };
  if (s === 'heart') return { kind: 'path', segments: heartSegments(box), closed: true };
  if (s === 'pentagon' || s === 'hexagon') {
    // pentagon: 下に頂点（90°）を持つホームベース型。hexagon: 上下に頂点を持つ六角形
    const degs = s === 'pentagon' ? [18, 90, 162, 234, 306] : [30, 90, 150, 210, 270, 330];
    const points = degs.map((d) => {
      const a = (d * Math.PI) / 180;
      return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
    });
    return { kind: 'polygon', points };
  }
  if (s === 'wave') {
    const points = [];
    const SAMPLES = 160;
    for (let i = 0; i < SAMPLES; i++) {
      const a = -Math.PI / 2 + (i / SAMPLES) * Math.PI * 2;
      const f = 1 + 0.06 * Math.sin(a * WAVE_COUNT);
      points.push({ x: cx + rx * f * Math.cos(a), y: cy + ry * f * Math.sin(a) });
    }
    return { kind: 'polygon', points };
  }
  if (s === 'flower') return { kind: 'arcs', arcs: mokoArcs(cx, cy, rx, ry, FLOWER_ARC_LEN, 8, 10) };
  if (s === 'drop') return { kind: 'path', segments: dropSegments(box), closed: true };
  if (s === 'tall') return { kind: 'ellipse', cx, cy, rx: Math.min(rx, ry * 0.75), ry };
  if (s === 'blob') {
    // 半径の変調は固定の位相・振幅（決定論的）なので、保存・再描画で同じ形になる
    const points = [];
    const SAMPLES = 120;
    for (let i = 0; i < SAMPLES; i++) {
      const a = -Math.PI / 2 + (i / SAMPLES) * Math.PI * 2;
      const f = 1 + 0.1 * Math.sin(a * 3 + 0.7) + 0.06 * Math.sin(a * 5 + 2.1) + 0.04 * Math.sin(a * 8 + 4.0);
      points.push({ x: cx + rx * f * Math.cos(a), y: cy + ry * f * Math.sin(a) });
    }
    return { kind: 'polygon', points };
  }
  if (s === 'trapezoid') {
    return {
      kind: 'polygon',
      points: [
        { x: x + w * 0.18, y }, { x: x + w * 0.82, y },
        { x: x + w, y: y + h }, { x, y: y + h },
      ],
    };
  }
  if (s === 'twin') return twinOutline(box);
  if (s === 'square') return { kind: 'rect', x, y, w, h };
  if (s === 'bolt') {
    // 稲妻: 上→左の張り出し→内側の切り込み→下の尖り→右の張り出し→切り込み→上
    const fr = [[0.62, 0], [0.18, 0.55], [0.4, 0.55], [0.3, 1], [0.82, 0.42], [0.58, 0.42]];
    return { kind: 'polygon', points: fr.map(([fx, fy]) => ({ x: x + fx * w, y: y + fy * h })) };
  }
  if (s === 'star') {
    const points = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
      const f = i % 2 === 0 ? 1.12 : 0.52;
      points.push({ x: cx + rx * f * Math.cos(a), y: cy + ry * f * Math.sin(a) });
    }
    return { kind: 'polygon', points };
  }
  if (s === 'sun') {
    const u = Math.min(rx, ry);
    const rays = [];
    for (let k = 0; k < SUN_RAYS; k++) {
      const a = (k / SUN_RAYS) * Math.PI * 2;
      rays.push({
        x1: cx + Math.cos(a) * u * 0.74, y1: cy + Math.sin(a) * u * 0.74,
        x2: cx + Math.cos(a) * u * 0.98, y2: cy + Math.sin(a) * u * 0.98,
      });
    }
    return { kind: 'sun', cx, cy, r: u * 0.62, rays };
  }
  if (s === 'clover') return cloverOutline(box);
  if (s === 'gear') {
    const points = [];
    const step = (Math.PI * 2) / GEAR_TEETH;
    for (let i = 0; i < GEAR_TEETH; i++) {
      const a = -Math.PI / 2 + i * step;
      for (const [f, rf] of [[0, 0.92], [0.18, 1.1], [0.45, 1.1], [0.63, 0.92]]) {
        const ang = a + f * step;
        points.push({ x: cx + rx * rf * Math.cos(ang), y: cy + ry * rf * Math.sin(ang) });
      }
    }
    return { kind: 'polygon', points };
  }
  if (s === 'arrow') {
    const fr = [[0, 0.35], [0.55, 0.35], [0.55, 0.1], [1, 0.5], [0.55, 0.9], [0.55, 0.65], [0, 0.65]];
    return { kind: 'polygon', points: fr.map(([fx, fy]) => ({ x: x + fx * w, y: y + fy * h })) };
  }
  if (s === 'cloudwide') return { kind: 'arcs', arcs: mokoArcs(cx, cy, rx, Math.min(ry, rx * 0.5)) };
  if (s === 'mokobig') return { kind: 'arcs', arcs: mokoArcs(cx, cy, rx, ry, MOKOBIG_ARC_LEN, 4) };
  if (s === 'curvetail') return curvetailOutline(box, tip);
  if (s === 'double') {
    return { kind: 'double', x, y, w, h, r: Math.min(NODE_RADIUS, w / 2, h / 2), inset: DOUBLE_INSET };
  }
  if (s === 'wide') return { kind: 'ellipse', cx, cy, rx, ry: ry * 0.75 };
  if (s === 'heartbig') return { kind: 'path', segments: heartSegments(box, true), closed: true };
  // 角丸半径 8 は豆図ノード（process）の角丸半径に合わせた
  return { kind: 'roundRect', x, y, w, h, r: Math.min(NODE_RADIUS, w / 2, h / 2) };
}

// オブジェクトの外接矩形（回転していない状態の {x, y, w, h}。x,y は左上）を返す。
// 回転の中心・選択枠・リサイズハンドルの位置の基準になる。
// public/editor.js に同じ計算がある（editor 側は balloon の文字幅を measureText で実測する）。
export function objBounds(o) {
  if (!o || typeof o !== 'object') return { x: 0, y: 0, w: 0, h: 0 };
  switch (o.type) {
    case 'node': case 'rect': case 'ellipse': case 'table':
      return { x: num(o.x), y: num(o.y), w: num(o.w), h: num(o.h) };
    case 'balloon': {
      // 箱は左端=o.x・下端=o.y で上に伸びる。幅は o.w 指定があればそれに従う
      const lay = balloonLayout(o.text || 'メモ', o.size || 17, undefined, 250, o.w || 0, balloonTextScale(o.shape));
      return { x: num(o.x), y: num(o.y) - lay.h, w: lay.w, h: lay.h };
    }
    case 'freehand': {
      if (Array.isArray(o.points) && o.points.length) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const p of o.points) {
          x0 = Math.min(x0, num(p.x)); y0 = Math.min(y0, num(p.y));
          x1 = Math.max(x1, num(p.x)); y1 = Math.max(y1, num(p.y));
        }
        return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      }
      return { x: num(o.x), y: num(o.y), w: 0, h: 0 };
    }
    case 'pin': {
      const r = num(o.size, 30) / 2;
      return { x: num(o.x) - r, y: num(o.y) - r, w: r * 2, h: r * 2 };
    }
    case 'stamp': {
      const s = num(o.size, 30) * 1.6;
      return { x: num(o.x) - s / 2, y: num(o.y) - s / 2, w: s, h: s };
    }
    case 'text': {
      const s = num(o.size, 20);
      return { x: num(o.x), y: num(o.y) - s, w: Math.max(10, String(o.text || '').length * s * 0.6), h: s * 1.3 };
    }
    default: {
      // 線系（line/arrow/leader/range/dimension）・cloud・hatch・edge: 2点の矩形
      const x = Math.min(num(o.x), num(o.x2)), y = Math.min(num(o.y), num(o.y2));
      return { x, y, w: Math.abs(num(o.x2) - num(o.x)), h: Math.abs(num(o.y2) - num(o.y)) };
    }
  }
}

// オブジェクトの回転中心（外接矩形の中心）。public/editor.js に同じ計算がある。
export function objCenter(o) {
  const b = objBounds(o);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}
