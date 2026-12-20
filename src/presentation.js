// The lesson host only sends playback commands to the isolated document.
// No generated code or messages from the frame run in the app.
function playback() {
  let current = 0,
    paused = false;
  const scenes = [...document.querySelectorAll('[data-scene]')];
  function select(index) {
    current = Math.max(0, Math.min(index, scenes.length - 1));
    scenes.forEach((el, i) => (el.hidden = i !== current));
    document.getAnimations().forEach((anim) => {
      anim.currentTime = 0;
      if (!paused) anim.play();
    });
  }
  if (scenes.length) select(0);
  addEventListener('message', (event) => {
    if (event.source !== parent) return;
    const action = event.data?.action;
    if (action === 'pause' || action === 'play') {
      paused = action === 'pause';
      document.getAnimations().forEach((anim) => (paused ? anim.pause() : anim.play()));
      document.querySelectorAll('video').forEach((video) => (paused ? video.pause() : video.play()));
    }
    if (action === 'next' || action === 'back') select(current + (action === 'next' ? 1 : -1));
  });
}
export function teachFrame(html) {
  const safe =
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\"><style>[hidden]{display:none!important}</style>";
  return (
    '<!doctype html>' +
    safe +
    '<script>addEventListener("DOMContentLoaded",' +
    playback.toString() +
    ')</script>' +
    html.replace(/<!doctype[^>]*>/i, '')
  );
}
export function controlFrame(frame, action) {
  if (!frame) return false;
  if (action === 'replay') frame.srcdoc = frame.srcdoc;
  else frame.contentWindow?.postMessage({ action }, '*');
  return true;
}
