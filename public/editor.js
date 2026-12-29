// 描画エディタ（写真編集・豆図簡易版 共通）Canvas方式。オブジェクトはJSONで保持し再編集可能。
(function () {
  const TPL_CELLS = {
    '': [['項目', '内容'], ['', ''], ['', '']],
    inspection: [['項目', '確認', '担当', '備考'], ['', '□', '', ''], ['', '□', '', ''], ['', '□', '', '']],
    quantity: [['品名', '規格', '数量', '単位', '備考'], ['', '', '', '', ''], ['', '', '', '', ''], ['', '', '', '', '']],
    ky: [['作業', '危険予知', '対策', '最重点安全目標'], ['', '', '', ''], ['', '', '', '']],
  };
  const TPL_NAMES = { '': '表', inspection: '点検チェック', quantity: '数量表', ky: 'KY記録' };
  // 雲マークの円弧列（lib/drawing.mjs の cloudArcs と同じ計算。辺を等分し半円弧でつなぐ）
  function cloudArcs(x, y, w, h, arcLen = 22) { // 弧の直径22は豆図 cloudPath の step に合わせた
    const W = Math.abs(w), H = Math.abs(h);
    const x0 = Math.min(x, x + w), y0 = Math.min(y, y + h);
    if (!W || !H) return [];
    const corners = [[x0, y0], [x0 + W, y0], [x0 + W, y0 + H], [x0, y0 + H], [x0, y0]];
    const arcs = [];
    for (let e = 0; e < 4; e++) {
      const [ax, ay] = corners[e]; const [bx, by] = corners[e + 1];
      const L = Math.hypot(bx - ax, by - ay);
      const n = Math.max(1, Math.round(L / arcLen)); const step = L / n;
      for (let i = 0; i < n; i++) {
        const sx = ax + (bx - ax) * (i / n), sy = ay + (by - ay) * (i / n);
        const ex = ax + (bx - ax) * ((i + 1) / n), ey = ay + (by - ay) * ((i + 1) / n);
        arcs.push({ cx: (sx + ex) / 2, cy: (sy + ey) / 2, r: step / 2, a0: Math.atan2(sy - (sy + ey) / 2, sx - (sx + ex) / 2) });
      }
    }
    return arcs;
  }
  // ノード中心→目標方向で輪郭と交わる点（lib/drawing.mjs の nodeBoundaryPoint と同じ計算）
  function nodeBoundaryPoint(node, tx, ty) {
    const cx = node.x + (node.w || 0) / 2, cy = node.y + (node.h || 0) / 2;
    const dx = tx - cx, dy = ty - cy;
    if (dx === 0 && dy === 0) return { x: cx, y: cy };
    const a = Math.max(1, (node.w || 0) / 2), b = Math.max(1, (node.h || 0) / 2);
    let t;
    if (node.kind === 'circle') t = 1 / Math.sqrt((dx / a) ** 2 + (dy / b) ** 2);
    else if (node.kind === 'diamond') t = 1 / (Math.abs(dx) / a + Math.abs(dy) / b);
    else t = Math.min(dx !== 0 ? a / Math.abs(dx) : Infinity, dy !== 0 ? b / Math.abs(dy) : Infinity);
    return { x: cx + dx * t, y: cy + dy * t };
  }
  // 吹き出しのレイアウト計算（lib/drawing.mjs の balloonLayout と同じ計算。
  // 文字幅は canvas の measureText で実測する）
  let balloonMeasureCtx = null;
  function balloonLayout(text, size, maxTextWidth = 250, fixedWidth = 0, textScale = 1) {
    const s = Number.isFinite(Number(size)) && Number(size) > 0 ? Number(size) : 17;
    if (!balloonMeasureCtx) balloonMeasureCtx = document.createElement('canvas').getContext('2d');
    balloonMeasureCtx.font = `${s}px sans-serif`;
    const m = (t) => balloonMeasureCtx.measureText(t).width;
    const lineHeight = s * 1.3;
    const pad = 10;
    // 箱幅の指定（自由リサイズ）がある場合はその幅で折り返す。高さは行数から自動
    const fixed = Number(fixedWidth) >= 60 ? Math.floor(Number(fixedWidth)) : 0;
    const scale = Number(textScale) > 0 && Number(textScale) <= 1 ? Number(textScale) : 1;
    const effMax = Math.max(10, (fixed ? Math.max(10, fixed - pad * 2) : maxTextWidth) * scale);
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
  // 吹き出しのしっぽの付け根2点（lib/drawing.mjs の balloonTailBase と同じ計算。
  // 付け根幅は上限28px・辺の35%以下に抑え、箱が大きくても細めの三角にする）
  function balloonTailBase(box, tip) {
    const { x, y, w, h } = box;
    const halfH = Math.max(2, Math.min(14, w * 0.175));
    const halfV = Math.max(2, Math.min(14, h * 0.175));
    const inside = tip.x > x && tip.x < x + w && tip.y > y && tip.y < y + h;
    if (inside) {
      const cx = x + w / 2;
      return [{ x: cx - halfH, y: y + h }, { x: cx + halfH, y: y + h }];
    }
    const px = Math.min(Math.max(tip.x, x), x + w);
    const py = Math.min(Math.max(tip.y, y), y + h);
    if (px === x || px === x + w) {
      const by = Math.min(Math.max(py, y + halfV), y + h - halfV);
      return [{ x: px, y: by - halfV }, { x: px, y: by + halfV }];
    }
    const bx = Math.min(Math.max(px, x + halfH), x + w - halfH);
    return [{ x: bx - halfH, y: py }, { x: bx + halfH, y: py }];
  }
  // 形ごとの文字幅係数（lib/drawing.mjs の BALLOON_TEXT_SCALE と同じ表）
  const BALLOON_TEXT_SCALE = {
    round: 1, oval: 0.9, moko: 0.92, giza: 0.85, think: 0.9,
    heart: 0.6, pentagon: 0.85, hexagon: 0.88, wave: 0.92, burst: 0.78,
    flower: 0.88, drop: 0.72, tall: 0.7, blob: 0.88, trapezoid: 0.88, twin: 0.8,
    square: 1, bolt: 0.45, star: 0.55, sun: 0.5, clover: 0.7, gear: 0.78,
    arrow: 0.6, cloudwide: 0.85, mokobig: 0.9, gizabig: 0.8, curvetail: 0.95,
    double: 0.92, wide: 0.85, heartbig: 0.68,
  };
  function balloonTextScale(shape) {
    return BALLOON_TEXT_SCALE[BALLOON_SHAPE_IDS.includes(shape) ? shape : 'round'];
  }
  // 三角のしっぽを描く形かどうか（lib/drawing.mjs の balloonHasTail と同じ判定）
  function balloonHasTail(shape) {
    const s = BALLOON_SHAPE_IDS.includes(shape) ? shape : 'round';
    return s !== 'think' && s !== 'heart' && s !== 'wave' && s !== 'burst' && s !== 'drop' && s !== 'twin'
      && s !== 'bolt' && s !== 'star' && s !== 'sun' && s !== 'arrow' && s !== 'heartbig' && s !== 'curvetail';
  }
  // しっぽの種類（lib/drawing.mjs の BALLOON_TAILS / balloonTailKind と同じ。
  // curve=カーブ一体型（既定）、triangle=従来の三角、dots=小丸チェーン、none=なし）
  const BALLOON_TAILS = ['curve', 'triangle', 'dots', 'none'];
  function balloonTailKind(tail) {
    return BALLOON_TAILS.includes(tail) ? tail : 'curve';
  }
  // カーブ一体型しっぽのパス計算（lib/drawing.mjs の balloonTailCurve と同じ計算）
  function balloonTailCurve(box, tip) {
    const { x, y, w, h } = box;
    const t = tip && Number.isFinite(tip.x) && Number.isFinite(tip.y)
      ? { x: tip.x, y: tip.y }
      : { x: x + w / 2, y: y + h + 44 };
    const base = balloonTailBase(box, t);
    const bc = { x: (base[0].x + base[1].x) / 2, y: (base[0].y + base[1].y) / 2 };
    const dx = t.x - bc.x, dy = t.y - bc.y;
    const len = Math.hypot(dx, dy) || 1;
    const dir = { x: dx / len, y: dy / len };
    const fwd = len * 0.15;
    const lat = 0.45;
    const ctrl = (b) => ({
      x: bc.x + (b.x - bc.x) * lat + dir.x * fwd,
      y: bc.y + (b.y - bc.y) * lat + dir.y * fwd,
    });
    return { base, ctrl1: ctrl(base[0]), ctrl2: ctrl(base[1]), tip: t };
  }
  // 先端ハンドル・先端の当たり判定が要るかどうか。
  // think（小丸チェーン）と curvetail（専用曲線）は常に対象。しっぽ対応形は
  // 種別が none のときだけ対象外（dots はチェーンの向きを変えるため対象）
  function balloonTipActive(o) {
    if (o.shape === 'think' || o.shape === 'curvetail') return true;
    return balloonHasTail(o.shape) && balloonTailKind(o.tail) !== 'none';
  }
  // 吹き出しの箱（左端=o.x、下端=o.y。サイズはレイアウトから決まり上に伸びる）とレイアウト。
  // o.w があれば箱幅はその値になり、文字はその幅で折り返される
  function balloonBox(o) {
    const lay = balloonLayout(o.text || 'メモ', o.size || 17, 250, o.w || 0, balloonTextScale(o.shape));
    return { box: { x: o.x, y: o.y - lay.h, w: lay.w, h: lay.h }, lay };
  }
  // 回転角（度）を -180〜180 に正規化（lib/drawing.mjs の normalizeRot と同じ計算）
  function normalizeRot(v) {
    let r = ((Number(v) || 0) + 180) % 360;
    if (r < 0) r += 360;
    r -= 180;
    if (r === -180) r = 180;
    return r;
  }
  // オブジェクトの外接矩形（回転していない状態。lib/drawing.mjs の objBounds と同じ計算）
  function objBounds(o) {
    switch (o.type) {
      case 'node': case 'rect': case 'ellipse': case 'table':
        return { x: o.x, y: o.y, w: o.w || 0, h: o.h || 0 };
      case 'balloon': {
        const { box } = balloonBox(o);
        return box;
      }
      case 'freehand': {
        if (o.points && o.points.length) {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const p of o.points) {
            x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y);
            x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
          }
          return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        }
        return { x: o.x, y: o.y, w: 0, h: 0 };
      }
      case 'pin': {
        const r = (o.size || 30) / 2;
        return { x: o.x - r, y: o.y - r, w: r * 2, h: r * 2 };
      }
      case 'stamp': {
        const s = (o.size || 30) * 1.6;
        return { x: o.x - s / 2, y: o.y - s / 2, w: s, h: s };
      }
      case 'text': {
        const s = o.size || 20;
        return { x: o.x, y: o.y - s, w: Math.max(10, (o.text || '').length * s * 0.6), h: s * 1.3 };
      }
      default: {
        const x = Math.min(o.x, o.x2), y = Math.min(o.y, o.y2);
        return { x, y, w: Math.abs(o.x2 - o.x), h: Math.abs(o.y2 - o.y) };
      }
    }
  }
  // オブジェクトの回転中心（外接矩形の中心。lib/drawing.mjs の objCenter と同じ計算）
  function objCenter(o) {
    const b = objBounds(o);
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  }
  // 矩形同士の重なり判定（範囲選択でオブジェクトの外接矩形とラバーバンドを比べる）
  function rectsOverlap(a, b) {
    return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
  }
  // しっぽの先端: (x2, y2)。アンカーとほぼ同点（クリックだけで作った場合）は箱の下に短いしっぽ
  function balloonTip(o) {
    const tip = { x: o.x2 || 0, y: o.y2 || 0 };
    if (Math.hypot(tip.x - o.x, tip.y - o.y) < 4) return { x: o.x + 18, y: o.y + 26 };
    return tip;
  }
  // 吹き出しの形（lib/drawing.mjs の BALLOON_SHAPES と id・並び順を一致させること）
  const BALLOON_SHAPES = [
    ['round', '角丸'], ['oval', '楕円'], ['moko', 'もこもこ'], ['giza', 'ギザギザ'],
    ['think', '思考'], ['heart', 'ハート'], ['pentagon', '五角形'], ['hexagon', '六角形'],
    ['wave', 'なみなみ'], ['burst', '爆発'], ['flower', '花形'], ['drop', 'しずく'],
    ['tall', '縦長'], ['blob', 'いびつ'], ['trapezoid', '台形'], ['twin', 'ふたつ丸'],
    ['square', '角四角'], ['bolt', '稲妻'], ['star', '星形'], ['sun', '太陽'],
    ['clover', 'クローバー'], ['gear', '歯車'], ['arrow', '矢印'], ['cloudwide', '雲・横長'],
    ['mokobig', 'もこもこ・大'], ['gizabig', 'ギザギザ・大'], ['curvetail', 'カーブしっぽ'], ['double', '二重枠'],
    ['wide', '横長楕円'], ['heartbig', 'ハート・大'],
  ];
  const BALLOON_SHAPE_IDS = BALLOON_SHAPES.map(([id]) => id);
  const BALLOON_SHAPE_LABEL = Object.fromEntries(BALLOON_SHAPES);
  // 形セレクトのグループ分け（全30種がいずれかのグループに入る）
  const BALLOON_SHAPE_GROUPS = [
    ['基本', ['round', 'oval', 'square', 'wide', 'tall', 'double', 'trapezoid', 'pentagon', 'hexagon']],
    ['マンガ風', ['moko', 'mokobig', 'giza', 'gizabig', 'burst', 'think', 'flower', 'cloudwide', 'wave', 'blob', 'curvetail', 'twin']],
    ['記号・その他', ['heart', 'heartbig', 'star', 'sun', 'bolt', 'arrow', 'gear', 'clover', 'drop']],
  ];
  // もこもこの弧列（lib/drawing.mjs の mokoArcs と同じ計算。flower は大きめの弧を 8〜10 枚に絞る）
  function mokoArcs(cx, cy, rx, ry, arcLen = 22, minN = 6, maxN = Infinity) {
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
  // 思考吹き出しの小丸チェーン（lib/drawing.mjs の thinkChain と同じ計算）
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
  // ハートの輪郭（lib/drawing.mjs の heartSegments と同じ計算。big は幅広版）
  function heartSegments(box, big = false) {
    const { x, y, w, h } = box;
    const cx = x + w / 2;
    const B = { x: cx, y: y + h };
    const L = { x, y: y + h * (big ? 0.4 : 0.34) };
    const N = { x: cx, y: y + h * (big ? 0.24 : 0.3) };
    const R = { x: x + w, y: y + h * (big ? 0.4 : 0.34) };
    return [
      { t: 'M', x: B.x, y: B.y },
      { t: 'C', x1: x + w * (big ? 0.02 : 0.08), y1: y + h * (big ? 0.78 : 0.72), x2: x, y2: y + h * (big ? 0.6 : 0.55), x: L.x, y: L.y },
      { t: 'C', x1: x, y1: y + h * (big ? 0.02 : 0.06), x2: cx - w * (big ? 0.3 : 0.22), y2: y + h * (big ? 0 : 0.02), x: N.x, y: N.y },
      { t: 'C', x1: cx + w * (big ? 0.3 : 0.22), y1: y + h * (big ? 0 : 0.02), x2: x + w, y2: y + h * (big ? 0.02 : 0.06), x: R.x, y: R.y },
      { t: 'C', x1: x + w, y1: y + h * (big ? 0.6 : 0.55), x2: x + w * (big ? 0.98 : 0.92), y2: y + h * (big ? 0.78 : 0.72), x: B.x, y: B.y },
    ];
  }
  // しずくの輪郭（lib/drawing.mjs の dropSegments と同じ計算）
  function dropSegments(box) {
    const { x, y, w, h } = box;
    const cx = x + w / 2;
    const B = { x: cx, y: y + h };
    const R = { x: x + w, y: y + h * 0.45 };
    const T = { x: cx, y };
    const L = { x, y: y + h * 0.45 };
    return [
      { t: 'M', x: B.x, y: B.y },
      { t: 'C', x1: x + w * 0.75, y1: y + h * 0.8, x2: x + w, y2: y + h * 0.68, x: R.x, y: R.y },
      { t: 'C', x1: x + w, y1: y + h * 0.18, x2: cx + w * 0.2, y2: y, x: T.x, y: T.y },
      { t: 'C', x1: cx - w * 0.2, y1: y, x2: x, y2: y + h * 0.18, x: L.x, y: L.y },
      { t: 'C', x1: x, y1: y + h * 0.68, x2: x + w * 0.25, y2: y + h * 0.8, x: B.x, y: B.y },
    ];
  }
  // ふたつ丸の union 輪郭（lib/drawing.mjs の twinOutline と同じ計算）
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
  // 複数の円の union の外側の弧（lib/drawing.mjs の unionArcs と同じ計算。clover 用）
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
        if (d + c.r <= o.r) { swallowed = true; return; }
        if (d >= c.r + o.r || d + o.r <= c.r) return;
        const th = Math.atan2(dy, dx);
        const al = Math.acos(Math.min(1, Math.max(-1, (d * d + c.r * c.r - o.r * o.r) / (2 * d * c.r))));
        covered.push([th - al, th + al]);
      });
      if (swallowed) return;
      if (!covered.length) {
        arcs.push({ cx: c.cx, cy: c.cy, r: c.r, a0: -Math.PI / 2, a1: Math.PI * 1.5 });
        return;
      }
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
  // クローバーの輪郭（lib/drawing.mjs の cloverOutline と同じ計算）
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
  // カーブしっぽの輪郭（lib/drawing.mjs の curvetailOutline と同じ計算）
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
      r: Math.min(8, w / 2, h / 2),
      tail: { base, ctrl, tip: { x: t.x, y: t.y } },
    };
  }
  // 吹き出しの輪郭（lib/drawing.mjs の balloonOutline と同じ計算）
  function balloonOutline(shape, box, tip) {
    const { x, y, w, h } = box;
    const s = BALLOON_SHAPE_IDS.includes(shape) ? shape : 'round';
    const cx = x + w / 2, cy = y + h / 2, rx = w / 2, ry = h / 2;
    if (s === 'oval') return { kind: 'ellipse', cx, cy, rx, ry };
    if (s === 'giza' || s === 'burst' || s === 'gizabig') {
      const spikes = s === 'burst' ? 24 : s === 'gizabig' ? 8 : 14;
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
        const f = 1 + 0.06 * Math.sin(a * 16);
        points.push({ x: cx + rx * f * Math.cos(a), y: cy + ry * f * Math.sin(a) });
      }
      return { kind: 'polygon', points };
    }
    if (s === 'flower') return { kind: 'arcs', arcs: mokoArcs(cx, cy, rx, ry, 60, 8, 10) };
    if (s === 'drop') return { kind: 'path', segments: dropSegments(box), closed: true };
    if (s === 'tall') return { kind: 'ellipse', cx, cy, rx: Math.min(rx, ry * 0.75), ry };
    if (s === 'blob') {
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
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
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
      const step = (Math.PI * 2) / 8;
      for (let i = 0; i < 8; i++) {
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
    if (s === 'mokobig') return { kind: 'arcs', arcs: mokoArcs(cx, cy, rx, ry, 48, 4) };
    if (s === 'curvetail') return curvetailOutline(box, tip);
    if (s === 'double') {
      return { kind: 'double', x, y, w, h, r: Math.min(8, w / 2, h / 2), inset: 5 };
    }
    if (s === 'wide') return { kind: 'ellipse', cx, cy, rx, ry: ry * 0.75 };
    if (s === 'heartbig') return { kind: 'path', segments: heartSegments(box, true), closed: true };
    return { kind: 'roundRect', x, y, w, h, r: Math.min(8, w / 2, h / 2) }; // 角丸8は豆図ノードに合わせた
  }
  // 塗り色の解決: 'transparent' は塗りなし、未指定は def
  function fillFor(o, def) {
    if (o.fill === 'transparent') return null;
    return o.fill || def;
  }
  function tableCsv(cells) {
    const esc = (v) => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return '﻿' + cells.map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
  }
  // パーツカタログ（public/parts.js）。読み込めない場合は最小限の予備で動かす
  const PARTS = window.MEMO_PARTS || {
    LINE_STYLES: [{ id: 'solid', name: '実線', dash: [] }, { id: 'dashed', name: '点線', dash: [10, 7] }],
    ARROW_STYLES: [['none', 'なし'], ['arrow', '矢印'], ['thin', '細矢印'], ['bold', '太矢印'], ['dot', '丸点'], ['slash', '斜線']].map(([id, name]) => ({ id, name })),
    HATCH_PATTERNS: [['diag-up', '斜線/'], ['diag-down', '斜線\\'], ['cross', 'クロス'], ['horizontal', '横線'], ['dots', 'ドット']].map(([id, name]) => ({ id, name })),
    STAMPS: [], STAMP_CATS: [], EMOJIS: [],
    TOOL_GROUPS: [
      { id: 'edit', name: '選択・編集', tools: [['select', '選択/移動']] },
      { id: 'shapes', name: '図形', tools: [['node-rect', 'ノード四角'], ['node-circle', 'ノード丸'], ['node-diamond', 'ノードひし形'], ['shape-rect', '四角'], ['shape-ellipse', '丸']] },
      { id: 'lines', name: '線・矢印', tools: [['line', '直線'], ['arrow', '矢印'], ['leader', '引き出し線'], ['connect', '接続']] },
      { id: 'notes', name: '注記', tools: [['pin', 'ピン'], ['balloon', '吹き出し'], ['text', 'テキスト'], ['stamp', 'スタンプ']] },
      { id: 'areas', name: '範囲・寸法', tools: [['cloud', '雲マーク'], ['hatch', 'ハッチ'], ['range', '範囲線'], ['dimension', '寸法線']] },
      { id: 'misc', name: 'その他', tools: [['freehand', '手書き'], ['table', '表']] },
    ],
  };
  // ツールはカテゴリ別リスト（TOOL_GROUPS）から組み立てる。パネル内にグループ見出し付きで並べる
  const TOOL_GROUPS = PARTS.TOOL_GROUPS;
  const TOOL_LABEL = {};
  for (const g of TOOL_GROUPS) for (const [id, label] of g.tools) TOOL_LABEL[id] = label;
  const LINE_DASH = {};
  for (const s of PARTS.LINE_STYLES) LINE_DASH[s.id] = s.dash || [];
  const HATCHES = PARTS.HATCH_PATTERNS.map((p) => [p.id, p.name]);
  const ARROWS = PARTS.ARROW_STYLES.map((p) => [p.id, p.name]);
  const STAMP_BY_ID = {};
  for (const s of PARTS.STAMPS) STAMP_BY_ID[s.id] = s;
  // スタンプのベクター図形（48x48座標系）を中心 (cx, cy)、一辺 box で描く
  function drawStampShapes(c, def, cx, cy, box, color) {
    const k = box / 48;
    c.save();
    c.translate(cx - box / 2, cy - box / 2);
    c.scale(k, k);
    c.strokeStyle = color; c.fillStyle = color;
    c.lineWidth = 2.4; // ローカル（48座標系）での太さ。実寸は box/48 倍される
    c.lineJoin = 'round'; c.lineCap = 'round';
    for (const sh of def.shapes) {
      c.beginPath();
      if (sh.t === 'l') { c.moveTo(sh.p[0], sh.p[1]); c.lineTo(sh.p[2], sh.p[3]); c.stroke(); }
      else if (sh.t === 'pl') { sh.p.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.stroke(); }
      else if (sh.t === 'pg') { sh.p.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.closePath(); if (sh.f) c.fill(); else c.stroke(); }
      else if (sh.t === 'c') { c.arc(sh.p[0], sh.p[1], sh.p[2], 0, Math.PI * 2); if (sh.f) c.fill(); else c.stroke(); }
      else if (sh.t === 'r') { c.rect(sh.p[0], sh.p[1], sh.p[2], sh.p[3]); if (sh.f) c.fill(); else c.stroke(); }
      else if (sh.t === 't') {
        c.font = `bold ${sh.size}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(sh.s, sh.x, sh.y); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      }
    }
    c.restore();
  }
  // ハッチ模様（矩形内側のみ。枠線は呼び出し側で描く）
  function drawHatchPattern(c, o, x, y, w, h) {
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
    c.strokeStyle = o.color; c.fillStyle = o.color; c.lineWidth = 1.4; c.setLineDash([]); // パターン線幅1.4は豆図ハッチに合わせた
    const line = (x1, y1, x2, y2) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
    const diagUp = (step, dash, pair) => {
      c.save(); if (dash) c.setLineDash(dash);
      for (let t = -h; t < w; t += step) {
        line(x + t, y + h, x + t + h, y);
        if (pair) line(x + t + 4, y + h, x + t + 4 + h, y);
      }
      c.restore();
    };
    const diagDown = (step) => { for (let t = 0; t < w + h; t += step) line(x + t, y, x + t - h, y + h); };
    const hLines = (step) => { for (let t = 0; t <= h; t += step) line(x, y + t, x + w, y + t); };
    const vLines = (step) => { for (let t = 0; t <= w; t += step) line(x + t, y, x + t, y + h); };
    const dots = (step, r) => {
      for (let yy = y + step / 2; yy < y + h; yy += step) for (let xx = x + step / 2; xx < x + w; xx += step) {
        c.beginPath(); c.arc(xx, yy, r, 0, Math.PI * 2); c.fill();
      }
    };
    switch (o.pattern) {
      case 'diag-down': diagDown(14); break;
      case 'cross': diagUp(14); diagDown(14); break;
      case 'grid': hLines(14); vLines(14); break;
      case 'horizontal': hLines(14); break;
      case 'vertical': vLines(14); break;
      case 'dots': dots(14, 1.8); break; // 間隔14・点半径1.8は豆図ハッチに合わせた
      case 'dots-large': dots(20, 4.5); break;
      case 'dots-dense': dots(9, 1.8); break;
      case 'wave':
        for (let yy = y + 8; yy < y + h; yy += 14) {
          c.beginPath(); c.moveTo(x - 4, yy);
          for (let px = x - 4; px < x + w; px += 16) {
            c.quadraticCurveTo(px + 4, yy - 6, px + 8, yy);
            c.quadraticCurveTo(px + 12, yy + 6, px + 16, yy);
          }
          c.stroke();
        }
        break;
      case 'brick': {
        const bh = 12, bw = 26;
        for (let row = 0, yy = y; yy < y + h; yy += bh, row++) {
          line(x, yy, x + w, yy);
          for (let xx = x + (row % 2 ? bw / 2 : 0); xx < x + w; xx += bw) line(xx, yy, xx, Math.min(yy + bh, y + h));
        }
        break;
      }
      case 'mesh': hLines(9); vLines(9); break;
      case 'diag-dash': diagUp(16, [7, 5]); break;
      case 'diag-double': diagUp(18, null, true); break;
      case 'zigzag':
        for (let yy = y + 7; yy < y + h; yy += 14) {
          c.beginPath(); c.moveTo(x, yy);
          let up = true;
          for (let px = x; px < x + w; px += 8) { c.lineTo(px + 8, up ? yy - 5 : yy + 5); up = !up; }
          c.stroke();
        }
        break;
      default: diagUp(14);
    }
    c.restore();
  }
  let seq = 0;
  const nid = () => 'o' + (++seq) + Date.now().toString(36);
  // よく使うツール（最近使ったツール）の保存キーと初期セット
  const RECENT_TOOLS_KEY = 'lmv2_recent_tools';
  const DEFAULT_RECENT_TOOLS = ['select', 'freehand', 'text', 'balloon'];
  // ツールバーに固定表示する5ツール（一覧ドロワーを開かなくても押せる）
  const FIXED_BAR_TOOLS = ['line', 'shape-rect', 'arrow', 'hatch', 'cloud'];

  class Editor {
    constructor(container, opts = {}) {
      this.kind = opts.kind || 'mamezu';
      this.w = opts.width || 900; this.h = opts.height || 640;
      this.objects = [];
      this.bgImage = null;
      this.tool = 'select';
      // 複数選択: selSet が選択中の id 集合（正）で、selected はその代表
      // （スタイルパネル・表パネル・ハンドルの対象）。this.selected への単一代入は
      // 従来どおり「その1つだけを選択」として selSet も追随させる
      this.selSet = new Set();
      this._selected = null;
      Object.defineProperty(this, 'selected', {
        get() { return this._selected; },
        set(o) { this._selected = o || null; this.selSet = new Set(o ? [o.id] : []); },
      });
      this.band = null; // 範囲選択（ラバーバンド）の矩形。ドラッグ中だけ持つ
      this.pendingNode = null;
      this.style = { color: '#e60012', width: 'thin', lineStyle: 'solid', startStyle: 'none', endStyle: 'arrow', pattern: 'diag-up', balloonShape: 'round', balloonTail: 'curve', stamp: 'ok', fill: 'transparent', textColor: '#111111' };
      this.recentTools = this.loadRecentTools();
      this.buildDom(container);
      this.bindOutsideClose();
      this.bind();
      this.draw();
    }
    // よく使うツール: 最近使った順に最大4つをブラウザに保存し、ツールバーのチップから即切替できる
    loadRecentTools() {
      try {
        const v = JSON.parse(localStorage.getItem(RECENT_TOOLS_KEY) || 'null');
        if (Array.isArray(v)) {
          const ids = v.filter((id) => TOOL_LABEL[id]);
          if (ids.length) return [...new Set(ids)].slice(0, 4);
        }
      } catch (e) { /* 保存が無ければ既定セット */ }
      return [...DEFAULT_RECENT_TOOLS];
    }
    saveRecentTools() {
      try { localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(this.recentTools)); } catch (e) { /* 保存できなくても動作は続ける */ }
    }
    pushRecentTool(id) {
      if (!TOOL_LABEL[id]) return;
      this.recentTools = [id, ...this.recentTools.filter((x) => x !== id)].slice(0, 4);
      this.saveRecentTools();
      this.renderFavChips();
    }
    renderFavChips() {
      if (!this.favToolsEl) return;
      this.favToolsEl.innerHTML = '';
      for (const id of this.recentTools) {
        const b = document.createElement('button'); b.type = 'button';
        b.className = 'toolbtn fav-chip' + (id === this.tool ? ' on' : '');
        b.dataset.tool = id; b.textContent = TOOL_LABEL[id] || id;
        b.onclick = () => this.setTool(id);
        this.favToolsEl.appendChild(b);
      }
    }
    // パネルの外側（キャンバス含む）を押したらパネルを閉じる。キャンバスへすぐ描き始められるようにするため
    bindOutsideClose() {
      document.addEventListener('pointerdown', (ev) => {
        const t = ev.target;
        if (this.barEl && this.barEl.contains(t)) return;
        if (this.toolPanel && this.toolPanel.contains(t)) return;
        if (this.stylePanel && this.stylePanel.contains(t)) return;
        this.toggleToolPanel(false);
        this.toggleStylePanel(false);
      });
    }
    setTool(id) {
      this.tool = id;
      this.container.querySelectorAll('.toolbtn[data-tool]').forEach((x) => x.classList.toggle('on', x.dataset.tool === id));
      if (this.elCurTool) this.elCurTool.textContent = TOOL_LABEL[id] || id;
      this.pushRecentTool(id);
      if (id !== 'stamp') this.toggleToolPanel(false);
    }
    toggleToolPanel(open) {
      if (!this.toolPanel) return;
      const show = open !== undefined ? open : this.toolPanel.style.display === 'none';
      this.toolPanel.style.display = show ? '' : 'none';
      if (show) this.toggleStylePanel(false); // 両方開くと場所を取るので排他にする
    }
    toggleStylePanel(open) {
      if (!this.stylePanel) return;
      const show = open !== undefined ? open : this.stylePanel.style.display === 'none';
      this.stylePanel.style.display = show ? '' : 'none';
      if (show) this.toggleToolPanel(false);
    }
    buildDom(container) {
      this.container = container;
      container.innerHTML = '';
      // エディタ全体を縦flexのルート（.editor-root）にまとめ、ツールバー固定＋キャンバスが残り領域を使う。
      // 100dvhレイアウト自体は index.html の body.editor-mode 用CSSが担う
      const root = document.createElement('div'); root.className = 'editor-root';
      this.rootEl = root;
      container.appendChild(root);
      // ツールバー: 常時表示は「現在のツール」「よく使うチップ」「スタイル開閉」だけに絞り、キャンバスを広く使う
      const bar = document.createElement('div'); bar.className = 'row editor-bar'; bar.style.marginBottom = '6px';
      this.barEl = bar;
      const toolBtn = document.createElement('button'); toolBtn.type = 'button'; toolBtn.className = 'toolbtn';
      this.elCurTool = document.createElement('span'); this.elCurTool.className = 'curtool'; this.elCurTool.textContent = TOOL_LABEL[this.tool] || this.tool;
      toolBtn.appendChild(document.createTextNode('🧰 ツール: ')); toolBtn.appendChild(this.elCurTool);
      toolBtn.onclick = () => this.toggleToolPanel();
      const styleBtn = document.createElement('button'); styleBtn.type = 'button'; styleBtn.className = 'toolbtn'; styleBtn.textContent = '🎨 スタイル';
      styleBtn.onclick = () => this.toggleStylePanel();
      this.favToolsEl = document.createElement('div'); this.favToolsEl.className = 'fav-tools';
      // よく使う5ツール（直線／四角／矢印／ハッチ／雲マーク）はツールバーに固定表示し、
      // 一覧ドロワーを開かなくても押せるようにする
      const fixedToolsEl = document.createElement('div'); fixedToolsEl.className = 'fav-tools fixed-tools';
      for (const id of FIXED_BAR_TOOLS) {
        const b = document.createElement('button'); b.type = 'button';
        b.className = 'toolbtn fav-chip fixed-tool' + (id === this.tool ? ' on' : '');
        b.dataset.tool = id; b.textContent = TOOL_LABEL[id] || id;
        b.onclick = () => this.setTool(id);
        fixedToolsEl.appendChild(b);
      }
      this.fixedToolsEl = fixedToolsEl;
      // 削除ボタンもツールバーに常時表示する（選択中が無ければ無効表示）
      const barDelBtn = document.createElement('button'); barDelBtn.type = 'button';
      barDelBtn.className = 'toolbtn bar-del'; barDelBtn.textContent = '🗑 削除'; barDelBtn.disabled = true;
      barDelBtn.onclick = () => this.deleteSelected();
      this.barDelBtn = barDelBtn;
      bar.appendChild(toolBtn); bar.appendChild(this.favToolsEl); bar.appendChild(fixedToolsEl); bar.appendChild(barDelBtn); bar.appendChild(styleBtn);
      root.appendChild(bar);
      this.renderFavChips();
      // キャンバスラッパ: ツール/スタイルのパネルはこの中に重ねて（オーバーレイ）表示し、開閉でレイアウトが動かないようにする
      const wrap = document.createElement('div'); wrap.className = 'canvas-wrap';
      this.canvasWrap = wrap;
      root.appendChild(wrap);
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'editor'; this.canvas.width = this.w; this.canvas.height = this.h;
      wrap.appendChild(this.canvas);
      this.ctx = this.canvas.getContext('2d');
      // ツールパネル: カテゴリ別リスト（グループ見出し付き、開閉式）
      const toolPanel = document.createElement('div'); toolPanel.className = 'tool-panel'; toolPanel.style.display = 'none';
      this.toolPanel = toolPanel;
      for (const g of TOOL_GROUPS) {
        const head = document.createElement('div'); head.className = 'tool-group'; head.textContent = g.name;
        toolPanel.appendChild(head);
        const row = document.createElement('div'); row.className = 'row';
        for (const [id, label] of g.tools) {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'toolbtn'; b.textContent = label;
          b.dataset.tool = id; if (id === this.tool) b.classList.add('on');
          b.onclick = () => this.setTool(id);
          row.appendChild(b);
        }
        toolPanel.appendChild(row);
      }
      wrap.appendChild(toolPanel);
      const styleRow = document.createElement('div'); styleRow.className = 'row style-panel'; styleRow.style.margin = '8px 0'; styleRow.style.display = 'none';
      this.stylePanel = styleRow;
      styleRow.innerHTML = `
        <label>色 <input type="color" class="st-color" value="#e60012"></label>
        <label>太さ <select class="st-width"><option value="thin">細</option><option value="medium">中</option></select></label>
        <label>線種 <select class="st-line">${PARTS.LINE_STYLES.map((s) => `<option value="${s.id}">${s.name}</option>`).join('')}</select></label>
        <label>始点 <select class="st-start">${ARROWS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
        <label>終点 <select class="st-end">${ARROWS.map(([v, l]) => `<option value="${v}"${v === 'arrow' ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>ハッチ <select class="st-pattern">${HATCHES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
        <label>吹き出し <select class="st-bshape">${BALLOON_SHAPE_GROUPS.map(([g, ids]) => `<optgroup label="${g}">${ids.map((id) => `<option value="${id}">${BALLOON_SHAPE_LABEL[id]}</option>`).join('')}</optgroup>`).join('')}</select></label>
        <label>しっぽ <select class="st-btail"><option value="curve">カーブ</option><option value="triangle">三角</option><option value="dots">丸チェーン</option><option value="none">なし</option></select></label>
        <label>塗り <select class="st-fillmode"><option value="transparent">透明（塗りなし）</option><option value="color">色で塗る</option></select> <input type="color" class="st-fill" value="#fff2b2"></label>
        <label>文字色 <input type="color" class="st-textcolor" value="#111111"></label>
        <label>文字 <input type="text" class="st-text" placeholder="テキスト/ラベル" style="width:160px"></label>
        <label>表テンプレ <select class="st-tpl"><option value="">なし（3×2）</option><option value="inspection">点検チェック</option><option value="quantity">数量表</option><option value="ky">KY記録</option></select></label>
        <button type="button" class="toolbtn st-rot-l">⟲ 回転 -15°</button>
        <button type="button" class="toolbtn st-rot-r">⟳ 回転 +15°</button>
        <button type="button" class="toolbtn st-rot-0">回転 0°に戻す</button>
        <button type="button" class="toolbtn st-dup">選択を複写</button>
        <button type="button" class="toolbtn st-del">選択を削除</button>`;
      wrap.appendChild(styleRow);
      this.el = {};
      for (const k of ['color', 'width', 'line', 'start', 'end', 'pattern', 'bshape', 'btail', 'text', 'tpl', 'fillmode', 'fill', 'textcolor']) {
        this.el[k] = styleRow.querySelector('.st-' + k);
      }
      const onFill = () => {
        this.style.fill = this.el.fillmode.value === 'transparent' ? 'transparent' : this.el.fill.value;
        this.applyStyle();
      };
      this.el.fillmode.onchange = onFill;
      this.el.fill.oninput = () => { this.el.fillmode.value = 'color'; onFill(); };
      this.el.textcolor.oninput = () => { this.style.textColor = this.el.textcolor.value; this.applyStyle(); };
      this.el.text.addEventListener('input', () => {
        if (this.selected) {
          if (this.selected.type === 'edge') this.selected.label = this.el.text.value;
          else this.selected.text = this.el.text.value;
          this.draw();
        }
      });
      this.el.color.oninput = () => { this.style.color = this.el.color.value; this.applyStyle(); };
      this.el.width.onchange = () => { this.style.width = this.el.width.value; this.applyStyle(); };
      this.el.line.onchange = () => { this.style.lineStyle = this.el.line.value; this.applyStyle(); };
      this.el.start.onchange = () => { this.style.startStyle = this.el.start.value; this.applyStyle(); };
      this.el.end.onchange = () => { this.style.endStyle = this.el.end.value; this.applyStyle(); };
      this.el.pattern.onchange = () => { this.style.pattern = this.el.pattern.value; this.applyStyle(); };
      this.el.bshape.onchange = () => { this.style.balloonShape = this.el.bshape.value; this.applyStyle(); };
      this.el.btail.onchange = () => { this.style.balloonTail = this.el.btail.value; this.applyStyle(); };
      this.buildStampPicker(toolPanel);
      styleRow.querySelector('.st-rot-l').onclick = () => this.rotateSelected(-15);
      styleRow.querySelector('.st-rot-r').onclick = () => this.rotateSelected(15);
      styleRow.querySelector('.st-rot-0').onclick = () => this.rotateSelected(0);
      styleRow.querySelector('.st-dup').onclick = () => this.duplicateSelected();
      styleRow.querySelector('.st-del').onclick = () => this.deleteSelected();
      // キャンバス内「表」オブジェクトのその場編集パネル
      this.tablePanel = document.createElement('div');
      this.tablePanel.className = 'card';
      this.tablePanel.style.display = 'none';
      root.appendChild(this.tablePanel);
      this.tableFocus = null; // {r, c}
    }
    // スタンプピッカー: カテゴリ（現場／記号／一般／絵文字）ごとに選べるグリッド。
    // ツールパネルの中に置き、常時表示しない（スペース節約）
    buildStampPicker(panel) {
      const wrap = document.createElement('div');
      wrap.className = 'stamp-picker';
      wrap.style.margin = '4px 0 8px';
      const head = document.createElement('div'); head.className = 'tool-group'; head.textContent = 'スタンプを選ぶ（選ぶとスタンプツールになります）';
      wrap.appendChild(head);
      const cats = document.createElement('div'); cats.className = 'row';
      const grid = document.createElement('div');
      grid.style.display = 'flex'; grid.style.flexWrap = 'wrap'; grid.style.gap = '4px'; grid.style.marginTop = '4px';
      const pick = (value) => {
        this.style.stamp = value;
        grid.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.stampValue === value));
        this.setTool('stamp');
        this.toggleToolPanel(false);
      };
      const render = (catId) => {
        grid.innerHTML = '';
        if (catId === 'emoji') {
          for (const e of PARTS.EMOJIS) {
            const b = document.createElement('button'); b.type = 'button'; b.className = 'toolbtn';
            b.textContent = e; b.style.fontSize = '20px'; b.dataset.stampValue = e;
            b.onclick = () => pick(e);
            grid.appendChild(b);
          }
          return;
        }
        for (const def of PARTS.STAMPS.filter((s) => s.cat === catId)) {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'toolbtn';
          b.dataset.stampValue = def.id; b.title = def.name;
          b.style.display = 'flex'; b.style.flexDirection = 'column'; b.style.alignItems = 'center';
          const cv = document.createElement('canvas'); cv.width = 40; cv.height = 40;
          drawStampShapes(cv.getContext('2d'), def, 20, 20, 36, '#333333');
          const lb = document.createElement('span'); lb.textContent = def.name; lb.style.fontSize = '9px';
          b.appendChild(cv); b.appendChild(lb);
          if (def.id === this.style.stamp) b.classList.add('on');
          b.onclick = () => pick(def.id);
          grid.appendChild(b);
        }
      };
      const catList = [...PARTS.STAMP_CATS, { id: 'emoji', name: '絵文字' }];
      catList.forEach((cat, i) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'toolbtn' + (i === 0 ? ' on' : '');
        b.textContent = `スタンプ・${cat.name}`;
        b.onclick = () => { cats.querySelectorAll('.toolbtn').forEach((x) => x.classList.toggle('on', x === b)); render(cat.id); };
        cats.appendChild(b);
      });
      wrap.appendChild(cats); wrap.appendChild(grid);
      panel.appendChild(wrap);
      if (catList.length) render(catList[0].id);
    }
    // 選択中の表オブジェクトをパネルで編集する（セル入力・行列追加削除・列幅・見出し行・テンプレ・CSV）
    refreshTablePanel() {
      const o = this.selected;
      const panel = this.tablePanel;
      if (!o || o.type !== 'table') { panel.style.display = 'none'; panel.innerHTML = ''; return; }
      if (!Array.isArray(o.colWidths) || o.colWidths.length !== (o.cells[0] || []).length) {
        const cols = Math.max(1, ...o.cells.map((r) => r.length));
        const def = o.w / cols;
        o.colWidths = Array.from({ length: cols }, (_, i) => (Number(o.colWidths && o.colWidths[i]) >= 20 ? o.colWidths[i] : def));
      }
      panel.style.display = '';
      panel.innerHTML = '';
      const title = document.createElement('div');
      title.innerHTML = '<strong>表の編集</strong> <span class="muted">セルを直接書き換えできます</span>';
      panel.appendChild(title);
      const table = document.createElement('table'); table.className = 'grid';
      o.cells.forEach((row, ri) => {
        const tr = document.createElement('tr');
        row.forEach((cell, ci) => {
          const td = document.createElement('td');
          if (o.header && ri === 0) td.style.background = '#eef3ff';
          const inp = document.createElement('input'); inp.value = cell;
          inp.style.width = Math.max(48, (o.colWidths[ci] || 80) - 8) + 'px';
          inp.onfocus = () => { this.tableFocus = { r: ri, c: ci }; };
          inp.oninput = () => { o.cells[ri][ci] = inp.value; this.draw(); };
          td.appendChild(inp); tr.appendChild(td);
        });
        table.appendChild(tr);
      });
      panel.appendChild(table);
      const ops = document.createElement('div'); ops.className = 'row'; ops.style.marginTop = '8px';
      const mkBtn = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sub small'; b.textContent = label; b.onclick = fn; ops.appendChild(b); return b; };
      const fr = () => (this.tableFocus ? this.tableFocus.r : o.cells.length - 1);
      const fc = () => (this.tableFocus ? this.tableFocus.c : (o.cells[0] || []).length - 1);
      mkBtn('行を追加', () => { o.cells.splice(fr() + 1, 0, Array(o.cells[0].length).fill('')); this.draw(); this.refreshTablePanel(); });
      mkBtn('行を削除', () => { if (o.cells.length > 1) { o.cells.splice(fr(), 1); this.tableFocus = null; this.draw(); this.refreshTablePanel(); } });
      mkBtn('列を追加', () => { const at = fc() + 1; o.cells.forEach((r) => r.splice(at, 0, '')); o.colWidths.splice(at, 0, 80); o.w = o.colWidths.reduce((a, b) => a + b, 0); this.draw(); this.refreshTablePanel(); });
      mkBtn('列を削除', () => { if (o.cells[0].length > 1) { const at = fc(); o.cells.forEach((r) => r.splice(at, 1)); o.colWidths.splice(at, 1); o.w = o.colWidths.reduce((a, b) => a + b, 0); this.tableFocus = null; this.draw(); this.refreshTablePanel(); } });
      const csvBtn = mkBtn('CSVで保存', () => {
        const blob = new Blob([tableCsv(o.cells)], { type: 'text/csv' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = (o.name || '表') + '.csv'; a.click();
      });
      csvBtn.style.marginLeft = '8px';
      const headLabel = document.createElement('label');
      const headChk = document.createElement('input'); headChk.type = 'checkbox'; headChk.checked = !!o.header;
      headChk.onchange = () => { o.header = headChk.checked; this.draw(); this.refreshTablePanel(); };
      headLabel.appendChild(headChk); headLabel.appendChild(document.createTextNode(' 見出し行（1行目）'));
      ops.appendChild(headLabel);
      panel.appendChild(ops);
      const widths = document.createElement('div'); widths.className = 'row'; widths.style.marginTop = '6px';
      const wlabel = document.createElement('span'); wlabel.className = 'muted'; wlabel.textContent = '列幅: ';
      widths.appendChild(wlabel);
      o.colWidths.forEach((w, ci) => {
        const inp = document.createElement('input'); inp.type = 'number'; inp.min = '24'; inp.step = '4';
        inp.value = Math.round(w); inp.style.width = '64px'; inp.title = `${ci + 1}列目`;
        inp.onchange = () => {
          const v = Math.max(24, Number(inp.value) || 24);
          if (ci < o.colWidths.length - 1) { // 隣の列と合計を保ちながら変える
            let d = v - o.colWidths[ci];
            d = Math.max(24 - o.colWidths[ci], Math.min(o.colWidths[ci + 1] - 24, d));
            o.colWidths[ci] += d; o.colWidths[ci + 1] -= d;
          } else { o.colWidths[ci] = v; o.w = o.colWidths.reduce((a, b) => a + b, 0); }
          this.draw(); this.refreshTablePanel();
        };
        widths.appendChild(inp);
      });
      const dragNote = document.createElement('span'); dragNote.className = 'muted';
      dragNote.textContent = '（キャンバス上の列の境目ドラッグでも変えられます）';
      widths.appendChild(dragNote);
      panel.appendChild(widths);
      const tplRow = document.createElement('div'); tplRow.className = 'row'; tplRow.style.marginTop = '6px';
      const sel = document.createElement('select');
      sel.innerHTML = '<option value="">テンプレート…</option><option value="inspection">点検チェック</option><option value="quantity">数量表</option><option value="ky">KY記録</option>';
      tplRow.appendChild(sel);
      const apply = document.createElement('button'); apply.type = 'button'; apply.className = 'sub small'; apply.textContent = 'テンプレートを適用（中身は置き換え）';
      apply.onclick = () => {
        const key = sel.value; if (!key) return;
        if (!confirm('表の中身をテンプレートで置き換えますか？')) return;
        o.cells = TPL_CELLS[key].map((r) => [...r]); o.name = TPL_NAMES[key];
        const cols = o.cells[0].length; const def = o.w / cols;
        o.colWidths = Array.from({ length: cols }, () => def);
        this.tableFocus = null; this.draw(); this.refreshTablePanel();
      };
      tplRow.appendChild(apply);
      panel.appendChild(tplRow);
    }
    // 選択中オブジェクトの一覧（selSet が正、並びはオブジェクトの順）
    selectedObjects() {
      return this.objects.filter((o) => this.selSet.has(o.id));
    }
    // 代表（selected）だけを差し替える（選択集合は変えない）
    setPrimary(o) { this._selected = o || null; }
    // オブジェクトを (dx, dy) だけ移動する（グループ移動用）。
    // edge は接続先ノードから導出されるので動かさない。自由線は点列ごとずらす
    moveObjBy(o, dx, dy) {
      if ((!dx && !dy) || o.type === 'edge') return;
      if (o.type === 'freehand' && Array.isArray(o.points)) {
        for (const pt of o.points) { pt.x += dx; pt.y += dy; }
      }
      o.x += dx; o.y += dy; o.x2 += dx; o.y2 += dy;
    }
    // 選択中を全部削除する（ツールバーの削除ボタン・スタイルパネルの削除・Deleteキー共通）
    deleteSelected() {
      const targets = this.selectedObjects();
      if (!targets.length) return;
      const ids = new Set(targets.map((o) => o.id));
      this.objects = this.objects.filter((o) => !ids.has(o.id));
      this.selected = null;
      this.draw(); this.refreshTablePanel();
    }
    applyStyle() {
      // スタイル変更は複数選択時も選択中全員に適用する
      const targets = this.selectedObjects();
      if (!targets.length) return;
      for (const o of targets) {
        Object.assign(o, {
          color: this.style.color, width: this.style.width, lineStyle: this.style.lineStyle,
          startStyle: this.style.startStyle, endStyle: this.style.endStyle, pattern: this.style.pattern,
          shape: this.style.balloonShape, tail: this.style.balloonTail,
          fill: this.style.fill, textColor: this.style.textColor,
        });
      }
      this.draw();
    }
    setBgImage(img) { this.bgImage = img; this.draw(); }
    loadDrawing(d) {
      this.objects = (d && d.objects) ? JSON.parse(JSON.stringify(d.objects)) : [];
      this.selected = null; this.draw(); this.refreshTablePanel();
    }
    getDrawing() {
      return { kind: this.kind, width: this.w, height: this.h, bgPhoto: this.kind === 'photo' ? 'photo' : null, objects: this.objects };
    }
    pos(ev) {
      const r = this.canvas.getBoundingClientRect();
      return { x: (ev.clientX - r.left) * (this.w / r.width), y: (ev.clientY - r.top) * (this.h / r.height) };
    }
    baseObj(type, p) {
      return { id: nid(), type, x: p.x, y: p.y, x2: p.x, y2: p.y, color: this.style.color, width: this.style.width,
        lineStyle: this.style.lineStyle, startStyle: this.style.startStyle, endStyle: this.style.endStyle,
        pattern: this.style.pattern, shape: this.style.balloonShape, tail: this.style.balloonTail, text: this.el.text.value || '', rotation: 0, rot: 0,
        fill: this.style.fill, textColor: this.style.textColor };
    }
    isBox(o) { return o.type === 'node' || o.type === 'table' || o.type === 'rect' || o.type === 'ellipse'; }
    // ポインタ座標を、オブジェクトの回転を打ち消したローカル座標に変換する。
    // center を渡すとその中心で変換する（リサイズ中は中心が動くため開始時の中心で固定する）
    toLocal(o, p, center) {
      const rot = o.rot || 0;
      if (!rot) return { x: p.x, y: p.y };
      const ctr = center || objCenter(o);
      const a = -rot * Math.PI / 180;
      const dx = p.x - ctr.x, dy = p.y - ctr.y;
      return { x: ctr.x + dx * Math.cos(a) - dy * Math.sin(a), y: ctr.y + dx * Math.sin(a) + dy * Math.cos(a) };
    }
    hit(p) {
      for (let i = this.objects.length - 1; i >= 0; i--) {
        const o = this.objects[i];
        // 回転しているオブジェクトは、ポインタを逆回転させてから従来の判定にかける
        if (this.hitObj(o, this.toLocal(o, p))) return o;
      }
      return null;
    }
    // ローカル座標（回転を打ち消した座標）での当たり判定
    hitObj(o, p) {
      if (o.type === 'balloon') {
        // 吹き出し: 箱の矩形内、またはしっぽの先端付近で当てる（しっぽの無い形は箱のみ）
        const { box } = balloonBox(o);
        if (p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h) return true;
        if (balloonTipActive(o)) {
          const tip = balloonTip(o);
          if (Math.hypot(p.x - tip.x, p.y - tip.y) <= 16) return true;
        }
        return false;
      }
      if (['line', 'arrow', 'leader', 'range', 'dimension'].includes(o.type)) {
        // 線系は中心からの距離ではなく、線分からの距離で当てる（長い線の端でも選べる）
        const dx = o.x2 - o.x, dy = o.y2 - o.y;
        const L2 = dx * dx + dy * dy;
        const t = L2 ? Math.max(0, Math.min(1, ((p.x - o.x) * dx + (p.y - o.y) * dy) / L2)) : 0;
        return Math.hypot(p.x - (o.x + dx * t), p.y - (o.y + dy * t)) <= 14;
      }
      const cx = this.isBox(o) ? o.x + (o.w || 0) / 2 : (o.x + o.x2) / 2;
      const cy = this.isBox(o) ? o.y + (o.h || 0) / 2 : (o.y + o.y2) / 2;
      const rad = this.isBox(o) ? Math.max(o.w || 0, o.h || 0) / 2 + 8 : 44;
      return Math.hypot(p.x - cx, p.y - cy) <= rad;
    }
    syncStyleFrom(o) {
      if (!o) return;
      this.style.color = o.color || this.style.color;
      this.style.width = o.width || 'thin';
      this.style.lineStyle = o.lineStyle || 'solid';
      this.el.color.value = this.style.color;
      this.el.width.value = this.style.width;
      this.el.line.value = this.style.lineStyle;
      if (o.startStyle) this.el.start.value = o.startStyle;
      if (o.endStyle) this.el.end.value = o.endStyle;
      if (o.pattern) this.el.pattern.value = o.pattern;
      if (o.shape) { this.style.balloonShape = o.shape; this.el.bshape.value = o.shape; }
      if (o.tail) { this.style.balloonTail = balloonTailKind(o.tail); this.el.btail.value = this.style.balloonTail; }
      if (o.stamp) this.style.stamp = o.stamp;
      if (o.fill === 'transparent' || o.fill) {
        this.style.fill = o.fill;
        this.el.fillmode.value = o.fill === 'transparent' ? 'transparent' : 'color';
        if (o.fill !== 'transparent') this.el.fill.value = o.fill;
      }
      if (o.textColor) { this.style.textColor = o.textColor; this.el.textcolor.value = o.textColor; }
      this.el.text.value = o.type === 'edge' ? (o.label || '') : (o.text || '');
    }
    // リサイズハンドルの位置（外接矩形の右下。回転していない状態のローカル座標）
    resizeHandlePos(o) {
      const b = objBounds(o);
      return { x: b.x + b.w, y: b.y + b.h };
    }
    // 選択中オブジェクトのリサイズハンドルに当たっているか（全型共通。回転時はローカル座標で判定）
    onResizeHandle(p) {
      const o = this.selected;
      if (!o || o.type === 'edge') return false;
      const lp = this.toLocal(o, p);
      const hp = this.resizeHandlePos(o);
      return Math.abs(lp.x - hp.x) <= 12 && Math.abs(lp.y - hp.y) <= 12;
    }
    // 選択中オブジェクトを回転させる（delta=0 で 0° に戻す）。rot は -180〜180 に正規化して保存
    rotateSelected(delta) {
      const o = this.selected;
      if (!o) return;
      o.rot = delta === 0 ? 0 : normalizeRot((o.rot || 0) + delta);
      o.rotation = o.rot;
      this.draw();
    }
    // 選択中オブジェクトを複写する（+16,+16 ずらして複製し、複製側を選択する）。
    // edge 自体は複写しない。node を複写しても接続（edge）は連れて行かない
    duplicateSelected() {
      const o = this.selected;
      if (!o || o.type === 'edge') return;
      const copy = JSON.parse(JSON.stringify(o));
      copy.id = nid();
      copy.x += 16; copy.y += 16; copy.x2 += 16; copy.y2 += 16;
      if (Array.isArray(copy.points)) copy.points = copy.points.map((pt) => ({ x: pt.x + 16, y: pt.y + 16 }));
      this.objects.push(copy);
      this.selected = copy;
      this.syncStyleFrom(copy);
      this.draw(); this.refreshTablePanel();
    }
    // 選択中の表の列の境目に当たっているか（当たれば列番号を返す）
    tableColBorder(p) {
      const o = this.selected;
      if (!o || o.type !== 'table' || !Array.isArray(o.colWidths)) return -1;
      if (p.y < o.y || p.y > o.y + o.h) return -1;
      let x = o.x;
      for (let i = 0; i < o.colWidths.length - 1; i++) {
        x += o.colWidths[i];
        if (Math.abs(p.x - x) <= 6) return i;
      }
      return -1;
    }
    bind() {
      let drag = null; let drawing = null;
      this.canvas.addEventListener('pointerdown', (ev) => {
        const p = this.pos(ev);
        if (this.tool === 'select') {
          const sel = this.selected;
          const single = this.selSet.size <= 1; // ハンドル類は単一選択のときだけ扱う
          if (sel && single) {
            const lp = this.toLocal(sel, p);
            // 吹き出し（選択中）のしっぽ先端をつかんだら、先端だけを動かす
            if (sel.type === 'balloon' && balloonTipActive(sel)) {
              const tip = balloonTip(sel);
              if (Math.hypot(lp.x - tip.x, lp.y - tip.y) <= 14) { drag = { tip: true, o: sel }; return; }
            }
            // 直線（選択中）の端点をつかんだら、その端点だけを動かす
            if (sel.type === 'line') {
              if (Math.hypot(lp.x - sel.x, lp.y - sel.y) <= 14) { drag = { endpoint: 1, o: sel }; return; }
              if (Math.hypot(lp.x - sel.x2, lp.y - sel.y2) <= 14) { drag = { endpoint: 2, o: sel }; return; }
            }
            // リサイズハンドル（全型共通。直線は端点ドラッグが拡縮を兼ねるので除く）
            if (sel.type !== 'line' && this.onResizeHandle(p)) {
              drag = { resize: true, o: sel, center: objCenter(sel), startLocal: lp, orig: JSON.parse(JSON.stringify(sel)) };
              return;
            }
            const col = this.tableColBorder(p);
            if (col >= 0) { drag = { col: true, o: sel, index: col, lastX: p.x }; return; }
          }
          const o = this.hit(p);
          if (ev.shiftKey) {
            // Shift+タップ／Shift+クリック: 選択集合への追加・解除
            if (o) {
              if (this.selSet.has(o.id)) {
                this.selSet.delete(o.id);
                if (this.selected === o) this.setPrimary(this.selectedObjects()[0] || null);
              } else {
                this.selSet.add(o.id);
                this.setPrimary(o);
                this.syncStyleFrom(o);
              }
            }
            this.draw(); this.refreshTablePanel(); return;
          }
          if (o) {
            // 選択集合に入っているものを掴んだら集合ごと移動、入っていなければ単一選択に切り替える
            if (!this.selSet.has(o.id)) this.selected = o;
            else this.setPrimary(o);
            drag = { group: true, lastX: p.x, lastY: p.y };
            this.syncStyleFrom(o); this.toggleStylePanel(true);
            this.draw(); this.refreshTablePanel(); return;
          }
          // 空き地からドラッグ: 範囲選択（ラバーバンド）を始める。まず選択を解除する
          this.selected = null;
          drag = { band: true, x0: p.x, y0: p.y };
          this.band = { x: p.x, y: p.y, w: 0, h: 0 };
          this.draw(); this.refreshTablePanel(); return;
        }
        if (this.tool === 'connect') {
          const o = this.hit(p);
          if (o && o.type === 'node') {
            if (!this.pendingNode) { this.pendingNode = o; this.selected = o; }
            else if (this.pendingNode.id !== o.id) {
              if (!this.objects.some((e) => e.type === 'edge' && e.from === this.pendingNode.id && e.to === o.id)) {
                this.objects.push({ id: nid(), type: 'edge', from: this.pendingNode.id, to: o.id, label: this.el.text.value || '', color: '#111111', width: 'thin', lineStyle: this.style.lineStyle, x: 0, y: 0, x2: 0, y2: 0, text: '' });
              }
              this.pendingNode = null;
            }
          }
          this.draw(); return;
        }
        if (this.tool.startsWith('node-')) {
          const kind = this.tool.slice(5);
          const o = this.baseObj('node', p); o.kind = kind; o.w = 130; o.h = 60; o.text = this.el.text.value || '';
          this.objects.push(o); this.selected = o; this.draw(); return;
        }
        if (this.tool === 'pin') { const o = this.baseObj('pin', p); o.number = this.objects.filter((x) => x.type === 'pin').length + 1; this.objects.push(o); this.selected = o; this.draw(); return; }
        if (this.tool === 'stamp') { const o = this.baseObj('stamp', p); o.stamp = this.style.stamp; o.size = 30; this.objects.push(o); this.selected = o; this.draw(); return; }
        if (this.tool === 'text') { const o = this.baseObj('text', p); o.size = 20; this.objects.push(o); this.selected = o; this.draw(); return; }
        if (this.tool === 'table') {
          const key = this.el.tpl.value || '';
          const o = this.baseObj('table', p);
          o.cells = TPL_CELLS[key].map((r) => [...r]); o.name = TPL_NAMES[key];
          o.header = key !== '';
          const cols = o.cells[0].length;
          o.w = Math.max(240, cols * 90); o.h = 40 * o.cells.length;
          o.colWidths = Array.from({ length: cols }, () => o.w / cols);
          this.objects.push(o); this.selected = o; this.syncStyleFrom(o);
          this.draw(); this.refreshTablePanel(); return;
        }
        // 2点系・自由線・四角／丸
        const type = this.tool === 'freehand' ? 'freehand' : this.tool.startsWith('shape-') ? this.tool.slice(6) : this.tool;
        drawing = this.baseObj(type, p);
        // 直線ツールで引いた線は矢印にしない（両端とも端点記号なしを既定にする）。
        // 矢印ツールは従来どおり。直線に後から矢印を付けたいときは、選択して
        // スタイルパネルの始点/終点で端点記号を選べば付け直せる
        if (drawing.type === 'line') { drawing.startStyle = 'none'; drawing.endStyle = 'none'; }
        if (drawing.type === 'freehand') drawing.points = [p];
        if (drawing.type === 'rect' || drawing.type === 'ellipse') { drawing.w = 0; drawing.h = 0; }
        this.objects.push(drawing); this.selected = drawing;
      });
      this.canvas.addEventListener('pointermove', (ev) => {
        const p = this.pos(ev);
        if (drag && drag.tip) {
          // 吹き出しのしっぽ先端だけを動かす（座標は回転を打ち消したローカル座標で保存）
          const lp = this.toLocal(drag.o, p);
          drag.o.x2 = lp.x; drag.o.y2 = lp.y;
          this.draw(); return;
        }
        if (drag && drag.endpoint) {
          const lp = this.toLocal(drag.o, p);
          if (drag.endpoint === 1) { drag.o.x = lp.x; drag.o.y = lp.y; }
          else { drag.o.x2 = lp.x; drag.o.y2 = lp.y; }
          this.draw(); return;
        }
        if (drag && drag.resize) {
          // リサイズ: 開始時の中心で逆回転したローカル座標の差分で、型ごとに拡縮する
          const o = drag.o; const orig = drag.orig;
          const lp = this.toLocal(o, p, drag.center);
          const dx = lp.x - drag.startLocal.x, dy = lp.y - drag.startLocal.y;
          const dist0 = Math.hypot(drag.startLocal.x - drag.center.x, drag.startLocal.y - drag.center.y);
          const dist1 = Math.hypot(lp.x - drag.center.x, lp.y - drag.center.y);
          const f = dist0 > 1 ? dist1 / dist0 : 1;
          const t = o.type;
          if (t === 'node' || t === 'rect' || t === 'ellipse' || t === 'table') {
            o.w = Math.max(t === 'table' ? 60 : 20, orig.w + dx);
            o.h = Math.max(t === 'table' ? 40 : 16, orig.h + dy);
            o.x2 = o.x + o.w; o.y2 = o.y + o.h;
            if (t === 'table' && Array.isArray(o.colWidths) && Array.isArray(orig.colWidths)) {
              o.colWidths = orig.colWidths.map((w) => (w / (orig.w || 1)) * o.w);
            }
          } else if (t === 'balloon') {
            // 吹き出しは箱幅だけを変える（文字はその幅で折り返し直され、高さは行数から自動）
            const w0 = orig.w || balloonBox(orig).box.w;
            o.w = Math.max(60, w0 + dx);
          } else if (t === 'text') {
            o.size = Math.min(200, Math.max(10, Math.round((orig.size || 20) * f)));
          } else if (t === 'stamp') {
            o.size = Math.min(300, Math.max(12, Math.round((orig.size || 30) * f)));
          } else if (t === 'pin') {
            o.size = Math.min(200, Math.max(12, Math.round((orig.size || 30) * f)));
          } else if (t === 'freehand') {
            // 自由線は原点（x, y）基準で点列ごと拡縮する
            o.points = (orig.points || []).map((pt) => ({ x: orig.x + (pt.x - orig.x) * f, y: orig.y + (pt.y - orig.y) * f }));
          } else {
            // 線系（line/arrow/leader/range/dimension）・雲・ハッチは終点側を拡縮する
            o.x2 = orig.x2 + dx; o.y2 = orig.y2 + dy;
          }
          this.draw(); return;
        }
        if (drag && drag.col) {
          const o = drag.o; const i = drag.index;
          const delta = p.x - drag.lastX;
          const MIN = 24;
          const d = Math.max(MIN - o.colWidths[i], Math.min(o.colWidths[i + 1] - MIN, delta));
          o.colWidths[i] += d; o.colWidths[i + 1] -= d;
          drag.lastX = p.x;
          this.draw(); return;
        }
        if (drag && drag.band) {
          // 範囲選択: ラバーバンドを更新し、重なったオブジェクトをその場で選択する
          // （edge は接続先に従属するので対象にしない。ごく小さい矩形では選択しない）
          const r = {
            x: Math.min(drag.x0, p.x), y: Math.min(drag.y0, p.y),
            w: Math.abs(p.x - drag.x0), h: Math.abs(p.y - drag.y0),
          };
          this.band = r;
          if (r.w > 4 || r.h > 4) {
            const hits = this.objects.filter((o) => o.type !== 'edge' && rectsOverlap(objBounds(o), r));
            this.selSet = new Set(hits.map((o) => o.id));
            this.setPrimary(hits.length ? hits[hits.length - 1] : null);
          }
          this.draw(); return;
        }
        if (drag && drag.group) {
          // 選択中の複数を一緒に移動する（単一選択でも同じ経路）
          const dx = p.x - drag.lastX, dy = p.y - drag.lastY;
          drag.lastX = p.x; drag.lastY = p.y;
          for (const o of this.selectedObjects()) this.moveObjBy(o, dx, dy);
          this.draw(); return;
        }
        if (drawing) {
          if (drawing.type === 'freehand') drawing.points.push(p);
          else if (drawing.type === 'rect' || drawing.type === 'ellipse') {
            drawing.w = p.x - drawing.x; drawing.h = p.y - drawing.y;
            drawing.x2 = p.x; drawing.y2 = p.y;
          } else { drawing.x2 = p.x; drawing.y2 = p.y; }
          this.draw();
        }
      });
      const up = () => {
        if (drawing && (drawing.type === 'rect' || drawing.type === 'ellipse')) {
          if (drawing.w < 0) { drawing.x += drawing.w; drawing.w = -drawing.w; }
          if (drawing.h < 0) { drawing.y += drawing.h; drawing.h = -drawing.h; }
          drawing.x2 = drawing.x + drawing.w; drawing.y2 = drawing.y + drawing.h;
          this.draw();
        }
        const hadBand = !!this.band;
        this.band = null; // 範囲選択の確定（選択集合はそのまま残る）
        drag = null; drawing = null;
        if (hadBand) this.draw();
        this.refreshTablePanel();
      };
      this.canvas.addEventListener('pointerup', up);
      this.canvas.addEventListener('pointerleave', up);
      // Ctrl+D / Cmd+D で選択中オブジェクトを複写する
      document.addEventListener('keydown', (ev) => {
        if (!(ev.ctrlKey || ev.metaKey) || (ev.key !== 'd' && ev.key !== 'D')) return;
        if (!this.selected) return;
        if (ev.target && ev.target.closest && ev.target.closest('input, textarea, select, [contenteditable]')) return;
        if (!this.canvas.offsetParent) return; // 非表示側のエディタ（写真／豆図の切替先）は反応しない
        ev.preventDefault();
        this.duplicateSelected();
      });
      // Delete / Backspace で選択中を全部削除する（入力欄にフォーカスがあるときは反応しない）
      document.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Delete' && ev.key !== 'Backspace') return;
        if (!this.selSet.size) return;
        if (ev.target && ev.target.closest && ev.target.closest('input, textarea, select, [contenteditable]')) return;
        if (!this.canvas.offsetParent) return; // 非表示側のエディタは反応しない
        ev.preventDefault();
        this.deleteSelected();
      });
    }
    // ---- 描画 ----
    draw() {
      const c = this.ctx; const W = this.w, H = this.h;
      c.clearRect(0, 0, W, H);
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H);
      if (this.bgImage) c.drawImage(this.bgImage, 0, 0, W, H);
      for (const o of this.objects) this.drawObj(c, o);
      // 選択枠は選択中全員に出す（複数選択対応）。ハンドル類は代表が単一選択のときだけ
      const selObjs = this.selectedObjects();
      for (const o of selObjs) {
        c.save();
        const rot = o.rot || 0;
        if (rot) {
          const ctr = objCenter(o);
          c.translate(ctr.x, ctr.y); c.rotate(rot * Math.PI / 180); c.translate(-ctr.x, -ctr.y);
        }
        c.strokeStyle = '#1a73e8'; c.setLineDash([6, 4]); c.lineWidth = 2;
        const b = objBounds(o);
        c.strokeRect(b.x - 8, b.y - 8, b.w + 16, b.h + 16);
        c.restore();
      }
      if (this.selected && selObjs.length === 1) {
        const o = this.selected;
        c.save();
        // ハンドルは、オブジェクトの回転に合わせて中心まわりに回して描く
        const rot = o.rot || 0;
        if (rot) {
          const ctr = objCenter(o);
          c.translate(ctr.x, ctr.y); c.rotate(rot * Math.PI / 180); c.translate(-ctr.x, -ctr.y);
        }
        if (o.type !== 'edge' && o.type !== 'line') { // 右下リサイズハンドル（全型共通）
          const hp = this.resizeHandlePos(o);
          c.setLineDash([]); c.fillStyle = '#1a73e8';
          c.fillRect(hp.x - 6, hp.y - 6, 12, 12);
        }
        if (o.type === 'line') { // 直線の端点ハンドル（ドラッグで端点だけ動く）
          c.setLineDash([]); c.fillStyle = '#ffffff'; c.strokeStyle = '#1a73e8'; c.lineWidth = 2;
          for (const [hx, hy] of [[o.x, o.y], [o.x2, o.y2]]) { c.fillRect(hx - 6, hy - 6, 12, 12); c.strokeRect(hx - 6, hy - 6, 12, 12); }
        }
        if (o.type === 'balloon' && balloonTipActive(o)) { // 吹き出しのしっぽ先端ハンドル（ドラッグで先端だけ動く。think は小丸チェーンの向き、none では出ない）
          const tip = balloonTip(o);
          c.setLineDash([]); c.fillStyle = '#ffffff'; c.strokeStyle = '#e60012'; c.lineWidth = 2;
          c.beginPath(); c.arc(tip.x, tip.y, 7, 0, Math.PI * 2); c.fill(); c.stroke();
        }
        c.restore();
      }
      if (this.band) {
        // 範囲選択中のラバーバンド矩形
        c.save();
        c.strokeStyle = '#1a73e8'; c.fillStyle = 'rgba(26,115,232,0.12)';
        c.setLineDash([4, 3]); c.lineWidth = 1.5;
        c.fillRect(this.band.x, this.band.y, this.band.w, this.band.h);
        c.strokeRect(this.band.x, this.band.y, this.band.w, this.band.h);
        c.restore();
      }
      // ツールバーの削除ボタンの有効・無効を選択状態に追随させる
      if (this.barDelBtn) this.barDelBtn.disabled = selObjs.length === 0;
    }
    strokeSetup(c, o) {
      c.strokeStyle = o.color; c.fillStyle = o.color;
      // 線幅は豆図の既定 3.5（medium はその2倍）。寸法線などは lineWidthPx で個別指定できる
      c.lineWidth = typeof o.lineWidthPx === 'number' ? o.lineWidthPx : (o.width === 'medium' ? 7 : 3.5);
      // 破線・点線は豆図方式で線幅に比例させる（dashed: 3.4w/2.2w、dotted: 0.1/2.4w）
      if (o.lineStyle === 'dashed') c.setLineDash([c.lineWidth * 3.4, c.lineWidth * 2.2]);
      else if (o.lineStyle === 'dotted') c.setLineDash([0.1, c.lineWidth * 2.4]);
      else c.setLineDash(LINE_DASH[o.lineStyle] || []);
      // 点線系は丸キャップで点らしく描く
      c.lineCap = (o.lineStyle === 'dotted' || o.lineStyle === 'dot-fine') ? 'round' : 'butt';
    }
    // 端点マーク: (x, y) を先端として ang 方向を向く形で描く（ローカル座標: 進行方向が +x、先端が原点）
    endMark(c, x, y, ang, style, o) {
      if (!style || style === 'none') return;
      c.save(); this.strokeSetup(c, o);
      c.translate(x, y); c.rotate(ang);
      const tri = (len, half, fill, white) => {
        c.beginPath(); c.moveTo(0, 0); c.lineTo(-len, -half); c.lineTo(-len, half); c.closePath();
        if (white) { c.save(); c.fillStyle = '#ffffff'; c.fill(); c.restore(); c.stroke(); }
        else if (fill) c.fill(); else c.stroke();
      };
      const dia = (fill) => {
        c.beginPath(); c.moveTo(2, 0); c.lineTo(-7, -6); c.lineTo(-16, 0); c.lineTo(-7, 6); c.closePath();
        if (fill) c.fill(); else { c.save(); c.fillStyle = '#ffffff'; c.fill(); c.restore(); c.stroke(); }
      };
      switch (style) {
        case 'dot': c.beginPath(); c.arc(0, 0, 5.5, 0, Math.PI * 2); c.fill(); break;
        case 'circle-open': c.beginPath(); c.arc(-3, 0, 6, 0, Math.PI * 2); c.save(); c.fillStyle = '#ffffff'; c.fill(); c.restore(); c.stroke(); break;
        case 'slash': c.beginPath(); c.moveTo(3, -9); c.lineTo(-3, 9); c.stroke(); break;
        case 'bar': c.beginPath(); c.moveTo(0, -9); c.lineTo(0, 9); c.stroke(); break;
        case 'cross':
          c.beginPath(); c.moveTo(-6, -6); c.lineTo(6, 6); c.moveTo(-6, 6); c.lineTo(6, -6); c.stroke(); break;
        case 'square': c.fillRect(-11, -5.5, 11, 11); break;
        case 'square-open': c.save(); c.fillStyle = '#ffffff'; c.fillRect(-11, -5.5, 11, 11); c.restore(); c.strokeRect(-11, -5.5, 11, 11); break;
        case 'thin': c.save(); c.lineWidth = 1.8; c.beginPath(); c.moveTo(-15, -5); c.lineTo(0, 0); c.lineTo(-15, 5); c.stroke(); c.restore(); break;
        case 'bold': tri(23, 10, true); break;
        case 'arrow-open': tri(17, 7, false, true); break;
        case 'reverse': c.beginPath(); c.moveTo(-17, 0); c.lineTo(0, -7); c.lineTo(0, 7); c.closePath(); c.fill(); break;
        case 'double': tri(13, 5.5, true); c.save(); c.translate(-12, 0); tri(13, 5.5, true); c.restore(); break;
        case 'diamond': dia(true); break;
        default: { // 'arrow': 豆図マーカー方式（長さ = 線幅×6.5、半幅 = 長さ/2 の塗り三角）
          const al = c.lineWidth * 6.5;
          tri(al, al / 2, true);
        }
      }
      c.restore();
    }
    lineWithEnds(c, o) {
      this.strokeSetup(c, o);
      c.beginPath(); c.moveTo(o.x, o.y); c.lineTo(o.x2, o.y2); c.stroke();
      const ang = Math.atan2(o.y2 - o.y, o.x2 - o.x);
      this.endMark(c, o.x2, o.y2, ang, o.endStyle, o);
      this.endMark(c, o.x, o.y, ang + Math.PI, o.startStyle, o);
      c.setLineDash([]);
    }
    drawText(c, text, x, y, size, color) {
      if (!text) return;
      c.save(); c.font = `${size || 18}px sans-serif`;
      const w = c.measureText(text).width;
      c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(x - 3, y - (size || 18), w + 6, (size || 18) + 8);
      c.fillStyle = color || '#111'; c.fillText(text, x, y); c.restore();
    }
    drawObj(c, o) {
      c.save();
      // 回転: 外接矩形の中心を軸に回してから描く（edge は接続先ノードから導出されるため対象外）
      const rot = o.rot || 0;
      if (rot && o.type !== 'edge') {
        const ctr = objCenter(o);
        c.translate(ctr.x, ctr.y); c.rotate(rot * Math.PI / 180); c.translate(-ctr.x, -ctr.y);
      }
      switch (o.type) {
        case 'pin': {
          const r = (o.size || 30) / 2; // 大きさは size（直径）。未指定は従来どおり半径15
          c.fillStyle = o.color; c.beginPath(); c.arc(o.x, o.y, r, 0, Math.PI * 2); c.fill();
          c.fillStyle = '#fff'; c.font = `bold ${Math.max(10, Math.round(r * 1.07))}px sans-serif`; c.textAlign = 'center'; c.fillText(String(o.number || 1), o.x, o.y + r * 0.33); c.textAlign = 'left';
          break;
        }
        case 'arrow': case 'line': this.lineWithEnds(c, o); break;
        case 'leader': {
          // 豆図方式: 先端 (x,y) → 肘 (x2,y2) → 水平の棚。先端に矢印、文字は肘の上に置く
          this.strokeSetup(c, o);
          const fs = o.size || 17; // 文字既定17は豆図引出線に合わせた
          c.font = `${fs}px sans-serif`;
          const dir = o.x2 >= o.x ? 1 : -1;
          const shelf = Math.max(70, c.measureText(o.text || '確認箇所').width + 16);
          const sx = o.x2 + dir * shelf;
          c.beginPath(); c.moveTo(o.x, o.y); c.lineTo(o.x2, o.y2); c.lineTo(sx, o.y2); c.stroke();
          this.endMark(c, o.x, o.y, Math.atan2(o.y - o.y2, o.x - o.x2), o.startStyle === 'none' ? 'arrow' : o.startStyle, o);
          c.setLineDash([]);
          if (o.text) {
            c.fillStyle = o.textColor || '#111';
            c.textAlign = dir > 0 ? 'left' : 'right';
            c.fillText(o.text, o.x2 + dir * 6, o.y2 - 6);
            c.textAlign = 'left';
          }
          break;
        }
        case 'dimension': {
          // 豆図方式: 線幅2.5、両端に矢印、端点に補助線（線に垂直な±14の短線）、
          // 文字は15px太字・白抜きラベル（高さ21）を中点の上に置く
          const d = { ...o, lineWidthPx: 2.5, startStyle: o.startStyle === 'none' ? 'arrow' : o.startStyle, endStyle: o.endStyle === 'none' ? 'arrow' : o.endStyle };
          this.strokeSetup(c, d);
          const ang = Math.atan2(o.y2 - o.y, o.x2 - o.x);
          const nx = -Math.sin(ang) * 14, ny = Math.cos(ang) * 14;
          c.beginPath();
          c.moveTo(o.x - nx, o.y - ny); c.lineTo(o.x + nx, o.y + ny);
          c.moveTo(o.x2 - nx, o.y2 - ny); c.lineTo(o.x2 + nx, o.y2 + ny);
          c.stroke();
          this.lineWithEnds(c, d);
          if (o.text) {
            const mx = (o.x + o.x2) / 2, my = (o.y + o.y2) / 2;
            c.font = 'bold 15px sans-serif';
            const tw = Math.max(40, [...o.text].length * 11 + 16);
            c.fillStyle = '#ffffff'; c.fillRect(mx - tw / 2, my - 25, tw, 21);
            c.fillStyle = o.textColor || '#111'; c.textAlign = 'center';
            c.fillText(o.text, mx, my - 9);
            c.textAlign = 'left';
          }
          break;
        }
        case 'range': {
          this.lineWithEnds(c, { ...o, startStyle: o.startStyle === 'none' ? 'slash' : o.startStyle, endStyle: o.endStyle === 'none' ? 'slash' : o.endStyle });
          this.drawText(c, o.text, (o.x + o.x2) / 2, Math.min(o.y, o.y2) - 8, 18, o.textColor || '#111');
          break;
        }
        case 'balloon': {
          this.strokeSetup(c, o);
          const size = o.size || 17;
          const { box, lay } = balloonBox(o);
          const bf = fillFor(o, '#ffffff');
          const shape = BALLOON_SHAPE_IDS.includes(o.shape) ? o.shape : 'round';
          const tip = balloonTip(o);
          const outline = balloonOutline(shape, box, tip);
          const tailKind = balloonTailKind(o.tail);
          const hasTailShape = balloonHasTail(shape);
          // tip が箱の中にあるか（balloonTailBase の inside 判定と同じ）
          const tipInside = tip.x > box.x && tip.x < box.x + box.w && tip.y > box.y && tip.y < box.y + box.h;
          // カーブ一体型のしっぽ（tip が箱の外にあるとき）は、箱を描いた後に重ねて
          // 一体化させる。それ以外のしっぽは従来どおり箱より先に描く
          const curveTail = hasTailShape && tailKind === 'curve' ? balloonTailCurve(box, tip) : null;
          const curveAfter = !!(curveTail && !tipInside);
          const drawChain = (chain) => {
            for (const cc of chain) {
              c.beginPath(); c.arc(cc.cx, cc.cy, cc.r, 0, Math.PI * 2);
              if (bf) { c.fillStyle = bf; c.fill(); }
              c.stroke();
            }
          };
          const drawCurvePath = (tc, closeBase) => {
            c.beginPath();
            c.moveTo(tc.base[0].x, tc.base[0].y);
            c.quadraticCurveTo(tc.ctrl1.x, tc.ctrl1.y, tc.tip.x, tc.tip.y);
            c.quadraticCurveTo(tc.ctrl2.x, tc.ctrl2.y, tc.base[1].x, tc.base[1].y);
            if (closeBase) c.closePath();
          };
          // しっぽ（箱より先に描く分）。塗りは箱と同じ、輪郭は箱の線色。
          // think は小丸チェーン、しっぽなしの形と curvetail（曲線しっぽ）はここでは描かない
          if (!curveAfter) {
            if (hasTailShape && tailKind === 'triangle') {
              const base = balloonTailBase(box, tip);
              c.beginPath();
              c.moveTo(base[0].x, base[0].y); c.lineTo(tip.x, tip.y); c.lineTo(base[1].x, base[1].y); c.closePath();
              if (bf) { c.fillStyle = bf; c.fill(); }
              c.stroke();
            } else if (curveTail) {
              // カーブ型で tip が箱の中: 箱より先に描き、箱の塗りで隠す（従来の三角と同じ扱い）
              drawCurvePath(curveTail, true);
              if (bf) { c.fillStyle = bf; c.fill(); }
              c.stroke();
            } else if (hasTailShape && tailKind === 'dots') {
              // 丸チェーン: think と同じ小丸の連なりを、しっぽ対応の全形で使う
              drawChain(thinkChain(box, tip));
            } else if (shape === 'think' && outline.chain) {
              drawChain(outline.chain);
            }
          }
          // 本体: 形（shape）で輪郭を変える。箱の矩形（左端=o.x、下端=o.y、サイズはレイアウト）が基準
          if (outline.kind === 'sun') {
            // 太陽: 放射線を先に描き、円の塗りで内側を隠す（塗りは円のみ）
            c.beginPath();
            for (const r of outline.rays) { c.moveTo(r.x1, r.y1); c.lineTo(r.x2, r.y2); }
            c.stroke();
          } else if (outline.kind === 'curvetail') {
            // カーブしっぽ: 付け根2点から tip へ2次ベジェで曲がりながら細くなる形を先に描く
            const t = outline.tail;
            c.beginPath();
            c.moveTo(t.base[0].x, t.base[0].y);
            c.quadraticCurveTo(t.ctrl.x, t.ctrl.y, t.tip.x, t.tip.y);
            c.quadraticCurveTo(t.ctrl.x, t.ctrl.y, t.base[1].x, t.base[1].y);
            c.closePath();
            if (bf) { c.fillStyle = bf; c.fill(); }
            c.stroke();
          }
          c.beginPath();
          if (outline.kind === 'ellipse') {
            c.ellipse(outline.cx, outline.cy, outline.rx, outline.ry, 0, 0, Math.PI * 2);
          } else if (outline.kind === 'sun') {
            c.arc(outline.cx, outline.cy, outline.r, 0, Math.PI * 2);
          } else if (outline.kind === 'rect') {
            c.rect(outline.x, outline.y, outline.w, outline.h);
          } else if (outline.kind === 'arcs') {
            // もこもこ・花形・ふたつ丸: 半円弧（ふたつ丸は2円の外側の弧）をつないで閉じたパスにする（塗りつぶし可）
            const a0 = outline.arcs[0];
            c.moveTo(a0.cx + a0.r * Math.cos(a0.a0), a0.cy + a0.r * Math.sin(a0.a0));
            for (const a of outline.arcs) c.arc(a.cx, a.cy, a.r, a.a0, a.a1, false);
            c.closePath();
          } else if (outline.kind === 'polygon') {
            // ギザギザ・爆発・多角形・なみなみ・いびつ: 点列ポリゴン（塗りつぶし可）
            outline.points.forEach((p, i) => { if (i === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y); });
            c.closePath();
          } else if (outline.kind === 'path') {
            // ハート・しずく: ベジェ曲線のパス（塗りつぶし可）
            for (const seg of outline.segments) {
              if (seg.t === 'M') c.moveTo(seg.x, seg.y);
              else c.bezierCurveTo(seg.x1, seg.y1, seg.x2, seg.y2, seg.x, seg.y);
            }
            c.closePath();
          } else {
            c.roundRect(box.x, box.y, box.w, box.h, outline.r);
          }
          if (bf) { c.fillStyle = bf; c.fill(); }
          c.stroke();
          if (outline.kind === 'double') {
            // 二重枠: 内側にもう1本の角丸枠を描く
            c.beginPath();
            c.roundRect(outline.x + outline.inset, outline.y + outline.inset,
              outline.w - outline.inset * 2, outline.h - outline.inset * 2, Math.max(0, outline.r - 2));
            c.stroke();
          }
          if (curveAfter) {
            // カーブ一体型しっぽ: 箱の輪郭を描いた後に重ね、箱と1つの形に見せる。
            // 塗りは付け根を箱の内側へ線幅+2px 食い込ませて、箱の辺の線のうち
            // 付け根区間を塗りで消してから、枠線は曲線だけを描く（付け根を
            // またぐ線は引かない）。付け根に境目の線が残らず、水滴が伸びた
            // ような一体型の輪郭になる。塗りなし（transparent）のときは
            // 曲線の枠線だけを重ねる
            const tc = curveTail;
            const bcx = (tc.base[0].x + tc.base[1].x) / 2, bcy = (tc.base[0].y + tc.base[1].y) / 2;
            let dx = tc.tip.x - bcx, dy = tc.tip.y - bcy;
            const dl = Math.hypot(dx, dy) || 1; dx /= dl; dy /= dl;
            const ext = c.lineWidth + 2;
            const in0 = { x: tc.base[0].x - dx * ext, y: tc.base[0].y - dy * ext };
            const in1 = { x: tc.base[1].x - dx * ext, y: tc.base[1].y - dy * ext };
            if (bf) {
              c.beginPath();
              c.moveTo(tc.base[0].x, tc.base[0].y);
              c.quadraticCurveTo(tc.ctrl1.x, tc.ctrl1.y, tc.tip.x, tc.tip.y);
              c.quadraticCurveTo(tc.ctrl2.x, tc.ctrl2.y, tc.base[1].x, tc.base[1].y);
              c.lineTo(in1.x, in1.y); c.lineTo(in0.x, in0.y); c.closePath();
              c.fillStyle = bf; c.fill();
            }
            drawCurvePath(tc, false);
            c.stroke();
          }
          // 文字: 複数行を1行ずつ描く。ハートだけは中央寄せで内側の帯に置く
          c.fillStyle = o.textColor || '#111'; c.font = `${size}px sans-serif`;
          if (shape === 'heart' || shape === 'heartbig') {
            c.textAlign = 'center';
            lay.lines.forEach((ln, i) => {
              c.fillText(ln, box.x + box.w / 2, box.y + box.h * 0.24 + size + i * lay.lineHeight);
            });
            c.textAlign = 'left';
          } else {
            lay.lines.forEach((ln, i) => {
              c.fillText(ln, box.x + lay.pad, box.y + lay.pad + size + i * lay.lineHeight);
            });
          }
          break;
        }
        case 'cloud': {
          // CAD風リビジョンクラウド: 辺を等分し、各区間を半円弧でつないで外側に膨らませる
          this.strokeSetup(c, o);
          const x = Math.min(o.x, o.x2), y = Math.min(o.y, o.y2), w = Math.abs(o.x2 - o.x), h = Math.abs(o.y2 - o.y);
          const arcs = cloudArcs(x, y, w, h, 22);
          if (arcs.length) {
            c.beginPath();
            c.moveTo(arcs[0].cx + arcs[0].r * Math.cos(arcs[0].a0), arcs[0].cy + arcs[0].r * Math.sin(arcs[0].a0));
            for (const a of arcs) c.arc(a.cx, a.cy, a.r, a.a0, a.a0 + Math.PI, false);
            c.closePath(); c.stroke();
          }
          this.drawText(c, o.text, x + 6, y + h + 24, 17, o.textColor || '#111');
          break;
        }
        case 'rect': case 'ellipse': {
          this.strokeSetup(c, o);
          const x = Math.min(o.x, o.x + (o.w || 0)), y = Math.min(o.y, o.y + (o.h || 0));
          const w = Math.abs(o.w || 0), h = Math.abs(o.h || 0);
          const f = fillFor(o, null);
          c.beginPath();
          if (o.type === 'ellipse') c.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
          else c.rect(x, y, w, h);
          if (f) { c.fillStyle = f; c.fill(); }
          c.stroke();
          if (o.text) {
            c.fillStyle = o.textColor || '#111'; c.font = '16px sans-serif'; c.textAlign = 'center';
            c.fillText(o.text, x + w / 2, y + h / 2 + 5); c.textAlign = 'left';
          }
          break;
        }
        case 'hatch': {
          const x = Math.min(o.x, o.x2), y = Math.min(o.y, o.y2), w = Math.abs(o.x2 - o.x), h = Math.abs(o.y2 - o.y);
          drawHatchPattern(c, o, x, y, w, h);
          this.strokeSetup(c, o); c.lineWidth = 2; c.strokeRect(x, y, w, h); // 枠の線幅2は豆図ハッチ既定に合わせた
          break;
        }
        case 'text': c.font = `${o.size || 20}px sans-serif`; c.fillStyle = o.textColor || o.color; c.fillText(o.text || 'テキスト', o.x, o.y); break;
        case 'stamp': {
          const def = STAMP_BY_ID[o.stamp];
          if (def) {
            // ベクタースタンプ: (o.x, o.y) を中心に描く
            drawStampShapes(c, def, o.x, o.y, (o.size || 30) * 1.6, o.color);
          } else {
            // 絵文字・旧形式（'OK' 等の文字列）はテキストで描く
            c.font = `${o.size || 30}px sans-serif`; c.fillStyle = o.color;
            c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillText(o.stamp || 'OK', o.x, o.y);
            c.textAlign = 'left'; c.textBaseline = 'alphabetic';
          }
          break;
        }
        case 'node': {
          this.strokeSetup(c, o);
          const nf = fillFor(o, '#ffffff');
          c.beginPath();
          if (o.kind === 'circle') c.ellipse(o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2, 0, 0, Math.PI * 2);
          else if (o.kind === 'diamond') { c.moveTo(o.x + o.w / 2, o.y); c.lineTo(o.x + o.w, o.y + o.h / 2); c.lineTo(o.x + o.w / 2, o.y + o.h); c.lineTo(o.x, o.y + o.h / 2); c.closePath(); }
          else c.roundRect(o.x, o.y, o.w, o.h, Math.min(8, o.w / 2, o.h / 2)); // 角丸8は豆図ノード（process）に合わせた
          if (nf) { c.fillStyle = nf; c.fill(); }
          c.stroke();
          const nfs = o.size || 19; // 文字既定19は豆図ノードに合わせた
          c.fillStyle = o.textColor || '#111'; c.font = `${nfs}px sans-serif`; c.textAlign = 'center';
          c.fillText(o.text || '', o.x + o.w / 2, o.y + o.h / 2 + nfs * 0.35); c.textAlign = 'left';
          break;
        }
        case 'edge': {
          const a = this.objects.find((n) => n.id === o.from); const b = this.objects.find((n) => n.id === o.to);
          if (a && b) {
            // 中心同士ではなく、両ノードの輪郭上の点同士を結ぶ（線が文字に重ならない）
            const ac = { x: a.x + (a.w || 0) / 2, y: a.y + (a.h || 0) / 2 };
            const bc = { x: b.x + (b.w || 0) / 2, y: b.y + (b.h || 0) / 2 };
            const p1 = nodeBoundaryPoint(a, bc.x, bc.y);
            const p2 = nodeBoundaryPoint(b, ac.x, ac.y);
            const line = { ...o, x: p1.x, y: p1.y, x2: p2.x, y2: p2.y, endStyle: 'arrow' };
            this.lineWithEnds(c, line);
            if (o.label) this.drawText(c, o.label, (line.x + line.x2) / 2, (line.y + line.y2) / 2 - 6, 15, o.textColor || '#111');
          }
          break;
        }
        case 'table': {
          // 豆図方式: 文字14px、罫線1.4、セル文字は中央寄せ・列幅-10で折り返し、行間は文字×1.25、見出し行は太字
          const rows = o.cells || [['']]; const cols = Math.max(...rows.map((r) => r.length));
          const widths = (Array.isArray(o.colWidths) && o.colWidths.length === cols)
            ? o.colWidths : rows[0].map(() => o.w / cols);
          const ch = o.h / rows.length;
          const tfs = 14, tlh = tfs * 1.25;
          c.fillStyle = '#fff'; c.fillRect(o.x, o.y, o.w, o.h);
          c.strokeStyle = '#333'; c.lineWidth = 1.4; c.setLineDash([]);
          rows.forEach((row, ri) => {
            let cx = o.x;
            row.forEach((cell, ci) => {
              const cw = widths[ci];
              if (o.header && ri === 0) { c.fillStyle = '#e2e8f0'; c.fillRect(cx, o.y + ri * ch, cw, ch); }
              c.strokeRect(cx, o.y + ri * ch, cw, ch);
              c.font = (o.header && ri === 0 ? 'bold ' : '') + `${tfs}px sans-serif`;
              // セル内折り返し（豆図 wrapText と同じく列幅-10 を上限に1文字ずつ測る）
              const maxW = Math.max(10, cw - 10);
              const lines = [];
              let cur = '';
              for (const chr of String(cell)) {
                if (cur && c.measureText(cur + chr).width > maxW) { lines.push(cur); cur = chr; }
                else cur += chr;
              }
              if (cur || !lines.length) lines.push(cur);
              const maxLines = Math.max(1, Math.floor((ch - 4) / tlh));
              const draw = lines.slice(0, maxLines);
              c.fillStyle = o.textColor || '#111'; c.textAlign = 'center';
              draw.forEach((ln, li) => {
                c.fillText(ln, cx + cw / 2, o.y + ri * ch + ch / 2 + (li - (draw.length - 1) / 2) * tlh + tfs * 0.35);
              });
              c.textAlign = 'left';
              cx += cw;
            });
          });
          break;
        }
        case 'freehand': {
          if (o.points && o.points.length > 1) {
            this.strokeSetup(c, o); c.beginPath(); c.moveTo(o.points[0].x, o.points[0].y);
            for (const p of o.points) c.lineTo(p.x, p.y); c.stroke();
          }
          break;
        }
      }
      c.restore();
    }
    toPngDataUrl() { this.draw(); return this.canvas.toDataURL('image/png'); }
  }
  window.MemoEditor = Editor;
})();
