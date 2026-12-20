import {
  createIcons,
  Monitor,
  Upload,
  Mic,
  AudioLines,
  ArrowLeft,
  Notebook,
  X,
  Eraser,
  Pause,
  Captions,
  ScanFace,
  MoveDiagonal2,
  MicOff,
  Play,
  Pencil,
  Trash2,
  Plus,
  GripVertical,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  ArrowRight,
} from 'lucide';
export const $ = (id) => document.getElementById(id);
export const escapeHtml = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const icon = (name) => '<i data-lucide="' + name + '"></i>';
export function icons() {
  createIcons({
    icons: {
      Monitor,
      Upload,
      Mic,
      AudioLines,
      ArrowLeft,
      Notebook,
      X,
      Eraser,
      Pause,
      Captions,
      ScanFace,
      MoveDiagonal2,
      MicOff,
      Play,
      Pencil,
      Trash2,
      Plus,
      GripVertical,
      ArrowUp,
      ArrowDown,
      RefreshCw,
      ArrowRight,
    },
  });
}
let errorTimer;
export function showError(msg) {
  const el = $('error');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => (el.hidden = true), 10000);
}
$('error').onclick = () => ($('error').hidden = true);
export function promptCard(title, body, fields = [], action = 'Save') {
  const d = $('modal');
  d.innerHTML =
    '<form method="dialog"><h2>' +
    escapeHtml(title) +
    '</h2><p>' +
    escapeHtml(body) +
    '</p>' +
    fields
      .map(
        ([label, value, type = 'text', optional = false]) =>
          '<label>' +
          escapeHtml(label) +
          '<input maxlength="300" ' +
          (optional ? '' : 'required') +
          ' type="' +
          type +
          '" value="' +
          escapeHtml(value) +
          '"></label>',
      )
      .join('') +
    '<div class="actions"><button type="button">Cancel</button><button class="primary">' +
    escapeHtml(action) +
    '</button></div></form>';
  return new Promise((resolve) => {
    let result = null;
    d.querySelector('button').onclick = () => d.close('cancel');
    d.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      const inputs = [...d.querySelectorAll('input')];
      if (inputs.some((i) => i.required && !i.value.trim())) return;
      result = inputs.map((i) => i.value.trim());
      d.close();
    };
    d.onclose = () => {
      resolve(result);
      d.replaceChildren();
    };
    d.showModal();
    d.querySelector('input')?.select();
  });
}
export let accessCode = sessionStorage.getItem('accessCode') || '';
export async function post(path, body, signal) {
  for (let attempt = 0; attempt < 4; attempt++) {
    signal?.throwIfAborted();
    const r = await fetch(path, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', 'X-Access-Code': accessCode },
      body: JSON.stringify(body),
    });
    if (r.status !== 401) return r;
    if (attempt === 3) break;
    const result = await promptCard(
      accessCode ? 'Try your code again' : 'Unlock lessons',
      'Your access code stays in this tab.',
      [['Access code', '', 'password']],
      'Unlock',
    );
    if (!result) throw new Error('Access cancelled.');
    accessCode = result[0];
    sessionStorage.setItem('accessCode', accessCode);
  }
  throw new Error('Check your access code and try again.');
}
export async function api(path, body, signal) {
  const r = await post(path, body, signal);
  return { r, data: await r.json().catch(() => ({})) };
}
const offline = () => ($('offline').hidden = navigator.onLine);
addEventListener('offline', offline);
addEventListener('online', offline);
offline();
