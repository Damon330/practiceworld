// Whiteboard player: draws the whiteboard protocol (write / line / rect / ellipse /
// path / erase on a 1600 × 900 board) as animated handwriting.
// Protocol from github.com/molly554/whiteboard-ai-tutor (MIT); this renderer is our own.
const NS = 'http://www.w3.org/2000/svg';
export const BOARD_W = 1600, BOARD_H = 900;
export const COLORS = { ink: '#1f2430', blue: '#2563eb', red: '#dc2626', green: '#15803d', gray: '#6b7280' };
const FONT = 'Caveat, "Segoe Print", "Comic Sans MS", cursive';

const el = (name, attrs = {}) => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  return e;
};
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const color = (c) => COLORS[c] || COLORS.ink;
// Bounding box on the board, including any nudge applied to the object.
const boxOf = (node) => { const b = node.getBBox(), dy = +node.dataset?.dy || 0; return { x: b.x, y: b.y + dy, width: b.width, height: b.height }; };

export class Whiteboard {
  constructor(container) {
    this.svg = el('svg', { viewBox: `0 0 ${BOARD_W} ${BOARD_H}`, class: 'wb-svg', role: 'img', 'aria-label': 'Whiteboard' });
    this.defs = el('defs');
    this.layer = el('g', { class: 'wb-layer' });
    this.pen = el('g', { class: 'wb-pen', style: 'display:none' });
    this.pen.append(el('circle', { r: 7, fill: COLORS.ink, opacity: 0.85 }), el('circle', { r: 14, fill: 'none', stroke: COLORS.ink, 'stroke-width': 2, opacity: 0.25 }));
    this.svg.append(this.defs, this.layer, this.pen);
    container.append(this.svg);
    this.objects = new Map(); // id -> { op, node }
    this.speed = 1;
    this.token = 0;           // bumps on clear() so running animations stop
    this.clipSeq = 0;
    this.fontReady = document.fonts?.load?.(`40px Caveat`).catch(() => {}) || Promise.resolve();
  }

  /** Remove everything at once and stop any drawing in progress. */
  clear() {
    this.token++;
    this.layer.replaceChildren();
    this.defs.replaceChildren();
    this.objects.clear();
    this.hidePen();
  }

  get isEmpty() { return this.objects.size === 0; }

  /** Draw one step's operations in order. Resolves when done (or when cleared). */
  async playOps(ops = []) {
    const tok = this.token;
    await this.fontReady;
    for (const op of ops.slice(0, 20)) {
      if (tok !== this.token) return;
      try { await this.doOp(op, tok); } catch (err) { console.warn('[whiteboard] skipped op', op, err); }
    }
    this.hidePen();
  }

  async doOp(op, tok) {
    if (!op || typeof op !== 'object') return;
    if (op.op === 'erase') return this.erase(op, tok);
    if (!op.id || typeof op.id !== 'string') op = { ...op, id: `auto${++this.clipSeq}` };
    if (this.objects.has(op.id)) { this.remove(op.id); } // same id: replace
    const built = this.build(op);
    if (!built) return;
    this.layer.append(built.node);
    if (op.op === 'write') this.avoidOverlap(built.node);
    this.objects.set(op.id, { op, node: built.node });
    await this.reveal(built, tok);
  }

  build(op) {
    const c = color(op.color);
    const g = el('g', { 'data-id': op.id, class: `wb-obj wb-${op.op}` });
    const strokes = [], texts = [];
    const fill = op.fill ? color(op.fill) : null;
    const width = num(op.width) ? Math.min(Math.max(op.width, 1), 14) : 5;
    const strokeAttrs = { stroke: c, 'stroke-width': width, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...(op.dash ? { 'stroke-dasharray': '14 12' } : {}) };

    switch (op.op) {
      case 'write': {
        if (typeof op.text !== 'string' || !num(op.x) || !num(op.y)) return null;
        const size = Math.max(24, Math.min(num(op.size) ? op.size : 40, 72));
        const anchor = op.anchor === 'middle' ? 'middle' : 'start';
        const t = el('text', { x: op.x, y: op.y + size * 0.82, fill: c, 'font-size': size, 'font-family': FONT, 'text-anchor': anchor, 'font-weight': 600 });
        op.text.split('\n').forEach((line, i) => {
          const ts = el('tspan', { x: op.x, dy: i === 0 ? 0 : size * 1.3 });
          ts.textContent = line || ' ';
          t.append(ts);
        });
        g.append(t);
        texts.push({ node: t, underline: !!op.underline, color: c, size });
        break;
      }
      case 'line': {
        if (![op.x1, op.y1, op.x2, op.y2].every(num)) return null;
        const p = el('path', { d: `M${op.x1} ${op.y1} L${op.x2} ${op.y2}`, ...strokeAttrs });
        g.append(p);
        strokes.push({ node: p, arrow: op.arrow, color: c, width });
        break;
      }
      case 'rect': {
        if (![op.x, op.y, op.w, op.h].every(num)) return null;
        const { x, y, w, h } = op;
        if (fill) g.append(el('rect', { x, y, width: w, height: h, rx: 6, fill, 'fill-opacity': 0, class: 'wb-fill' }));
        const p = el('path', { d: `M${x} ${y} H${x + w} V${y + h} H${x} Z`, ...strokeAttrs });
        g.append(p);
        strokes.push({ node: p, color: c, width });
        break;
      }
      case 'ellipse': {
        if (![op.cx, op.cy, op.rx, op.ry].every(num)) return null;
        const { cx, cy, rx, ry } = op;
        const rot = num(op.rotate) ? ` rotate(${op.rotate} ${cx} ${cy})` : '';
        if (fill) g.append(el('ellipse', { cx, cy, rx, ry, fill, 'fill-opacity': 0, class: 'wb-fill', transform: rot.trim() || undefined }));
        const d = `M${cx + rx} ${cy} A${rx} ${ry} 0 1 1 ${cx - rx} ${cy} A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}`;
        const p = el('path', { d, ...strokeAttrs, transform: rot.trim() || undefined });
        g.append(p);
        strokes.push({ node: p, color: c, width });
        break;
      }
      case 'path': {
        if (typeof op.d !== 'string' || !/^[\sMLHVCSQTAZmlhvcsqtaz0-9.,\-e]+$/.test(op.d)) return null;
        if (fill) g.append(el('path', { d: op.d, fill, 'fill-opacity': 0, class: 'wb-fill' }));
        const p = el('path', { d: op.d, ...strokeAttrs });
        g.append(p);
        strokes.push({ node: p, arrow: op.arrow, color: c, width });
        break;
      }
      default:
        return null;
    }
    return { node: g, strokes, texts, op };
  }

  async reveal({ node, strokes, texts }, tok) {
    const dy = +node.dataset.dy || 0;
    // Text: wipe in left to right with the pen following.
    for (const t of texts) {
      const bb = t.node.getBBox();
      const id = `wbclip${++this.clipSeq}`;
      const clip = el('clipPath', { id });
      const r = el('rect', { x: bb.x - 4, y: bb.y - 6, width: 0, height: bb.height + 12 });
      clip.append(r);
      this.defs.append(clip);
      t.node.setAttribute('clip-path', `url(#${id})`);
      const chars = t.node.textContent.length;
      const lines = t.node.childNodes.length;
      await this.animate(Math.max(300, chars * 55), (k) => {
        r.setAttribute('width', (bb.width + 8) * k);
        this.movePen(bb.x + bb.width * k, dy + bb.y + bb.height * (lines > 1 ? k : 0.75), t.color);
      }, tok);
      t.node.removeAttribute('clip-path');
      clip.remove();
      if (t.underline) {
        const u = el('path', { d: `M${bb.x} ${bb.y + bb.height + 4} L${bb.x + bb.width} ${bb.y + bb.height + 4}`, stroke: t.color, 'stroke-width': 4, 'stroke-linecap': 'round', fill: 'none' });
        node.append(u);
        await this.drawStroke({ node: u, color: t.color }, tok);
      }
    }
    for (const s of strokes) await this.drawStroke(s, tok);
    const fills = node.querySelectorAll('.wb-fill');
    if (fills.length) await this.animate(300, (k) => fills.forEach((f) => f.setAttribute('fill-opacity', 0.16 * k)), tok);
  }

  async drawStroke(s, tok) {
    const p = s.node;
    const len = p.getTotalLength?.() || 0;
    if (len > 0) {
      const dashed = p.getAttribute('stroke-dasharray');
      if (dashed) {
        await this.animate(450, (k) => { p.style.opacity = k; const q = p.getPointAtLength(len * k); this.movePen(q.x, q.y, s.color); }, tok);
      } else {
        p.setAttribute('stroke-dasharray', `${len + 2} ${len + 2}`);
        await this.animate(Math.min(2000, Math.max(250, len * 1.6)), (k) => {
          p.setAttribute('stroke-dashoffset', (len + 2) * (1 - k));
          const q = p.getPointAtLength(len * k);
          this.movePen(q.x, q.y, s.color, p.getAttribute('transform'));
        }, tok);
        p.removeAttribute('stroke-dasharray');
        p.removeAttribute('stroke-dashoffset');
      }
    }
    if (s.arrow && len > 0) {
      const ends = s.arrow === 'both' ? [[len, len - 1], [0, 1]] : [[len, len - 1]];
      for (const [a, b] of ends) {
        const tip = p.getPointAtLength(a), back = p.getPointAtLength(Math.max(0, Math.min(len, b)));
        const ang = Math.atan2(tip.y - back.y, tip.x - back.x), L = 16 + (s.width || 5) * 1.6;
        const d = `M${tip.x - L * Math.cos(ang - 0.45)} ${tip.y - L * Math.sin(ang - 0.45)} L${tip.x} ${tip.y} L${tip.x - L * Math.cos(ang + 0.45)} ${tip.y - L * Math.sin(ang + 0.45)}`;
        p.parentNode?.append(el('path', { d, stroke: s.color, 'stroke-width': s.width || 5, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      }
    }
  }

  async erase(op, tok) {
    let ids = [];
    if (op.all) ids = [...this.objects.keys()];
    else if (Array.isArray(op.ids)) ids = op.ids.filter((id) => this.objects.has(id));
    else if (op.region && [op.region.x, op.region.y, op.region.w, op.region.h].every(num)) {
      const { x, y, w, h } = op.region;
      for (const [id, o] of this.objects) {
        const b = boxOf(o.node), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
        if (cx >= x && cx <= x + w && cy >= y && cy <= y + h) ids.push(id);
      }
    }
    if (!ids.length) return;
    const nodes = ids.map((id) => this.objects.get(id).node);
    await this.animate(280, (k) => nodes.forEach((n) => n.setAttribute('opacity', 1 - k)), tok);
    if (tok === this.token) ids.forEach((id) => this.remove(id));
  }

  /** Models sometimes put text on top of other text: move new text down (or up) into free space. */
  avoidOverlap(node) {
    const others = [...this.objects.values()].filter((o) => o.op.op === 'write').map((o) => boxOf(o.node));
    if (!others.length) return;
    const hits = (b) => others.some((o) => b.x < o.x + o.width && b.x + b.width > o.x && b.y < o.y + o.height && b.y + b.height > o.y);
    const b0 = node.getBBox();
    if (!hits(b0)) return;
    const step = Math.max(12, b0.height / 3);
    for (let i = 1; i <= 12; i++) {
      for (const dy of [i * step, -i * step]) {
        const b = { x: b0.x, y: b0.y + dy, width: b0.width, height: b0.height };
        if (b.y < 20 || b.y + b.height > BOARD_H - 20 || hits(b)) continue;
        node.setAttribute('transform', `translate(0 ${dy})`);
        node.dataset.dy = String(dy);
        return;
      }
    }
  }

  remove(id) {
    const o = this.objects.get(id);
    if (o) { o.node.remove(); this.objects.delete(id); }
  }

  /** What is on the board (for interruptions): id, type, bounding box, text. */
  getState() {
    return [...this.objects.entries()].map(([id, { op, node }]) => {
      const b = boxOf(node);
      return { id, type: op.op, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), ...(op.text ? { text: op.text } : {}) };
    });
  }

  movePen(x, y, c, transform) {
    this.pen.style.display = '';
    let px = x, py = y;
    if (transform) {
      // Rotated ellipses: map the point through the rotation.
      const m = /rotate\(([-\d.e]+) ([-\d.e]+) ([-\d.e]+)\)/.exec(transform);
      if (m) {
        const a = (+m[1] * Math.PI) / 180, ox = +m[2], oy = +m[3];
        px = ox + (x - ox) * Math.cos(a) - (y - oy) * Math.sin(a);
        py = oy + (x - ox) * Math.sin(a) + (y - oy) * Math.cos(a);
      }
    }
    this.pen.setAttribute('transform', `translate(${px} ${py})`);
    this.pen.querySelectorAll('circle').forEach((n, i) => n.setAttribute(i ? 'stroke' : 'fill', c));
  }

  hidePen() { this.pen.style.display = 'none'; }

  animate(ms, frame, tok) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || this.instant) { frame(1); return Promise.resolve(); }
    const dur = ms / (this.speed || 1);
    return new Promise((resolve) => {
      let t0 = performance.now(), last = t0;
      const tick = (now) => {
        if (tok !== this.token) return resolve();
        if (this.paused) t0 += now - last;
        last = now;
        const k = Math.min(1, (now - t0) / dur);
        frame(k);
        if (k < 1) next();
        else resolve();
      };
      // Use an animation frame when the browser gives one, but a timer too: frames are
      // paused or throttled in hidden, minimised or covered windows, and the lesson must go on.
      const next = () => {
        let fired = false;
        const go = () => { if (fired) return; fired = true; cancelAnimationFrame(raf); clearTimeout(timer); tick(performance.now()); };
        const raf = requestAnimationFrame(go);
        const timer = setTimeout(go, 34);
      };
      next();
    });
  }
}
