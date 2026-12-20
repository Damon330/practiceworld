// Makes the round Ada bubble draggable anywhere on screen (mouse, touch or arrow keys)
// and remembers where it was left.
const KEY = 'ada-position';
const MARGIN = 12;

export function makeDraggable(node) {
  let x = 0, y = 0;

  const size = () => ({ w: node.offsetWidth, h: node.offsetHeight });
  const clamp = () => {
    const { w, h } = size();
    x = Math.min(Math.max(MARGIN, x), Math.max(MARGIN, innerWidth - w - MARGIN));
    y = Math.min(Math.max(MARGIN, y), Math.max(MARGIN, innerHeight - h - MARGIN));
  };
  const apply = () => { clamp(); node.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`; };
  const save = () => {
    const { w, h } = size();
    // Saved as a share of the free space, so it lands in the same spot on any window size.
    const fx = x / Math.max(1, innerWidth - w), fy = y / Math.max(1, innerHeight - h);
    try { localStorage.setItem(KEY, JSON.stringify({ fx, fy })); } catch {}
  };
  const restore = () => {
    const { w, h } = size();
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
    if (saved && Number.isFinite(saved.fx) && Number.isFinite(saved.fy)) {
      x = saved.fx * (innerWidth - w);
      y = saved.fy * (innerHeight - h);
    } else {
      // Default: bottom-right, above the input bar.
      x = innerWidth - w - 28;
      y = innerHeight - h - (innerWidth < 900 ? 120 : 140);
    }
    apply();
  };

  let drag = null;
  node.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: x, oy: y, moved: false };
    node.setPointerCapture(e.pointerId);
  });
  node.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    node.classList.add('dragging');
    x = drag.ox + dx; y = drag.oy + dy;
    apply();
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved) save();
    drag = null;
    node.classList.remove('dragging');
  };
  node.addEventListener('pointerup', end);
  node.addEventListener('pointercancel', end);

  node.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 64 : 20;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!moves[e.key]) return;
    e.preventDefault();
    x += moves[e.key][0]; y += moves[e.key][1];
    apply(); save();
  });

  addEventListener('resize', restore);
  // The bubble's size can change (CSS breakpoint), so place it once layout is ready.
  requestAnimationFrame(restore);
}
