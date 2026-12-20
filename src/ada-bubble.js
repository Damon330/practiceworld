export function makeDraggable(node) {
  let key = 'ada-position';
  let mode = 'bubble';
  const handle = node.querySelector('button');
  let saved, drag;
  try {
    saved = JSON.parse(localStorage.getItem(key));
  } catch {}
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
  function place(x, y, size) {
    const w = clamp(size, 78, Math.min(innerWidth, innerHeight) - 40);
    node.style.width = w + 'px';
    node.style.left = clamp(x, 10, innerWidth - w - 10) + 'px';
    node.style.top = clamp(y, 10, innerHeight - w - 10) + 'px';
  }
  function restore() {
    const board = document.querySelector('.paper').getBoundingClientRect();
    if (mode !== 'bubble' && !saved) {
      const wide = innerHeight <= 540 && innerWidth > innerHeight;
      const intro = mode === 'intro';
      const size = Math.min(
        board.width * (wide && intro ? 0.27 : 0.76),
        board.height * (intro && !wide ? 0.4 : 0.64),
        intro ? 300 : 470,
      );
      place(
        board.x + board.width * (wide && intro ? 0.18 : 0.5) - size / 2,
        board.y + board.height * (intro && !wide ? 0.28 : 0.46) - size / 2,
        size,
      );
      return;
    }
    const size = saved?.size || clamp(innerWidth * 0.145, 100, Math.min(208, innerHeight * 0.26));
    const w = Math.min(size, Math.min(innerWidth, innerHeight) - 40);
    if (Number.isFinite(saved?.fx) && Number.isFinite(saved?.fy)) {
      place(saved.fx * (innerWidth - w), saved.fy * (innerHeight - w), w);
    } else place(board.right - w - 18, board.top + 18, w);
  }
  function save() {
    const { x, y, width } = node.getBoundingClientRect();
    saved = { fx: x / (innerWidth - width), fy: y / (innerHeight - width), size: width };
    try {
      localStorage.setItem(key, JSON.stringify(saved));
    } catch {}
  }
  node.onpointerdown = (e) => {
    if (drag || e.button !== 0) return;
    drag = {
      id: e.pointerId,
      resize: handle.contains(e.target),
      sx: e.clientX,
      sy: e.clientY,
      rect: node.getBoundingClientRect(),
    };
    node.setPointerCapture(e.pointerId);
  };
  node.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return;
    const { x, y, width } = drag.rect;
    const dx = e.clientX - drag.sx,
      dy = e.clientY - drag.sy;
    if (drag.resize) place(x, y, width + (Math.abs(dx) > Math.abs(dy) ? dx : dy));
    else place(x + dx, y + dy, width);
  };
  node.onlostpointercapture = (e) => {
    if (drag?.id === e.pointerId) {
      drag = null;
      save();
    }
  };
  node.onkeydown = (e) => {
    const move = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      '+': [1, 0],
      '=': [1, 0],
      '-': [-1, 0],
    }[e.key];
    if (!move) return;
    e.preventDefault();
    const { x, y, width } = node.getBoundingClientRect();
    const [dx, dy] = move.map((n) => n * 16);
    if (e.target === handle || e.key.length === 1) place(x, y, width + dx + dy);
    else place(x + dx, y + dy, width);
    save();
  };
  document.getElementById('reset').onclick = () => {
    saved = null;
    try {
      localStorage.removeItem(key);
    } catch {}
    restore();
  };
  addEventListener('resize', restore);
  new ResizeObserver(restore).observe(document.querySelector('.paper'));
  return function layout(next) {
    mode = next;
    key = next === 'bubble' ? 'ada-position' : 'ada-' + next;
    saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(key));
    } catch {}
    restore();
  };
}
