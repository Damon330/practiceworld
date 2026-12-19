import { createClient } from '@keyframelabs/sdk';
import { bindAgentToSession, startMicrophone } from '@keyframelabs/elements';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';
import { TutorAgent } from './tutor-agent.js';
import { LiveTutorAgent } from './live-agent.js';

const $ = (id) => document.getElementById(id);
const ui = {
  stage: $('stage'), video: $('avatar-video'), audio: $('avatar-audio'),
  start: $('start-btn'), stop: $('stop-btn'), mic: $('mic-btn'),
  status: $('status'), timer: $('timer'), caption: $('caption'), you: $('you-said'),
  board: $('board'), empty: $('board-empty'), clear: $('clear-btn'),
  form: $('ask-form'), input: $('ask-input'), error: $('error'),
};

let client = null, agent = null, mic = null, unbind = null;
let muted = false, startedAt = 0, tick = null;
const history = []; // recent conversation lines, sent as context to the generator

// Access code (only asked for when the server has ACCESS_CODE set). Kept for this tab only.
let accessCode = sessionStorage.getItem('accessCode') || '';
async function api(path, body) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Access-Code': accessCode },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await r.json().catch(() => ({}));
    if (r.status !== 401 || data.error !== 'access_code') return { r, data };
    const code = prompt(attempt ? 'That code was wrong. Enter the access code:' : 'Enter the access code to use the tutor:');
    if (code === null) throw new Error('An access code is needed to start a lesson.');
    accessCode = code.trim();
    sessionStorage.setItem('accessCode', accessCode);
  }
  throw new Error('Wrong access code.');
}

// ---------- Board ----------
function addCard(kind, title) {
  ui.empty.hidden = true;
  const card = document.createElement('article');
  card.className = `card card-${kind}`;
  card.innerHTML = `<header><span class="tag">${{ note: 'Note', code: 'Code', animation: 'Animation', diagram: 'Diagram' }[kind]}</span><h3></h3><div class="actions"></div></header><div class="body"></div>`;
  card.querySelector('h3').textContent = title || '';
  ui.board.appendChild(card);
  requestAnimationFrame(() => card.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  return card;
}

function writeNote({ title, markdown }) {
  const card = addCard('note', title);
  card.querySelector('.body').innerHTML = DOMPurify.sanitize(marked.parse(markdown || ''));
  card.querySelectorAll('pre code').forEach((el) => hljs.highlightElement(el));
}

function showCode(card, { language, code }) {
  const body = card.querySelector('.body');
  body.innerHTML = '<pre><code></code></pre>';
  const el = body.querySelector('code');
  el.textContent = code;
  if (hljs.getLanguage(language)) el.className = `language-${language}`;
  hljs.highlightElement(el);
  card.querySelector('.tag').textContent = language && language !== 'plaintext' ? language : 'Code';
  addAction(card, 'Copy', async (btn) => {
    await navigator.clipboard.writeText(code);
    btn.textContent = 'Copied';
    setTimeout(() => (btn.textContent = 'Copy'), 1500);
  });
}

function showFrame(card, html) {
  const body = card.querySelector('.body');
  body.innerHTML = '';
  const frame = document.createElement('iframe');
  // Generated code runs sandboxed: scripts allowed, but no access to this page,
  // cookies, forms, pop-ups or top-level navigation.
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('title', card.querySelector('h3').textContent);
  frame.srcdoc = html;
  body.appendChild(frame);
  addAction(card, 'Replay', () => { frame.srcdoc = html; });
  addAction(card, 'Full screen', () => body.requestFullscreen?.());
}

function addAction(card, label, fn) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'mini';
  b.textContent = label;
  b.onclick = () => fn(b);
  card.querySelector('.actions').appendChild(b);
}

async function createVisual({ kind, title, request }) {
  const card = addCard(kind, title);
  card.classList.add('pending');
  card.querySelector('.body').innerHTML = `<div class="making"><span class="spinner"></span>Making the ${kind}…</div>`;
  try {
    const { r, data } = await api('/api/generate', { kind, request, context: history.slice(-8).join('\n') });
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
    card.classList.remove('pending');
    if (kind === 'code') showCode(card, data);
    else showFrame(card, data.html);
    requestAnimationFrame(() => card.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    agent?.notify(`The ${kind} "${title}" is now on the board. Briefly point the learner to it and explain what to notice.`, true);
  } catch (err) {
    card.classList.remove('pending');
    card.classList.add('failed');
    card.querySelector('.body').innerHTML = `<div class="making">Couldn't make this: ${escapeHtml(err.message)}</div>`;
    agent?.notify(`Making the ${kind} "${title}" failed (${err.message}). Apologise briefly and explain it in words instead.`, true);
  }
}

function clearBoard() {
  ui.board.querySelectorAll('.card').forEach((c) => c.remove());
  ui.empty.hidden = false;
}

// Called by the agent for every tool call except set_emotion.
// It must answer quickly, so slow work (create_visual) runs in the background.
function handleTool(name, args) {
  switch (name) {
    case 'write_on_board': writeNote(args); return { ok: true, shown: 'on the board' };
    case 'create_visual':
      if (!['code', 'animation', 'diagram'].includes(args.kind)) return { error: 'kind must be code, animation or diagram' };
      createVisual(args);
      return { ok: true, status: 'Being made now. It appears on the board in a few seconds; keep talking meanwhile.' };
    case 'clear_board': clearBoard(); return { ok: true };
    default: return { error: `Unknown tool ${name}` };
  }
}

// ---------- Session ----------
async function start() {
  hideError();
  setStatus('Connecting…', 'busy');
  ui.start.disabled = true;
  try {
    const { r, data: s } = await api('/api/session');
    if (!r.ok) throw new Error(s.error || `HTTP ${r.status}`);

    client = createClient({
      serverUrl: s.sessionDetails.server_url,
      participantToken: s.sessionDetails.participant_token,
      agentIdentity: s.sessionDetails.agent_identity,
      onVideoTrack: (track) => {
        ui.video.srcObject = new MediaStream([track]);
        ui.video.play().catch(() => {});
        ui.stage.classList.add('live');
      },
      onAudioTrack: (track) => {
        ui.audio.srcObject = new MediaStream([track]);
        ui.audio.play().catch(() => {});
      },
      onAgentStateChange: (state) => {
        ui.stage.dataset.speaking = state === 'speaking';
        if (client) setStatus(state === 'speaking' ? 'Ada is speaking' : 'Listening…', 'live');
      },
      onClose: (reason) => { if (client) stop(reason === 'room_deleted' ? 'The session reached its time limit.' : 'The session ended.'); },
      onError: (err) => showError(err.message),
    });

    // GPT-Live (gpt-live-*) or the older Realtime API, chosen on the server by OPENAI_VOICE_MODEL.
    agent = s.openai.mode === 'live' ? new LiveTutorAgent(handleTool) : new TutorAgent(handleTool);
    unbind = bindAgentToSession(agent, client);
    agent.on('transcriptDelta', (d) => { ui.caption.textContent = d.fullText; });
    agent.on('transcript', (t) => {
      history.push(`${t.role === 'user' ? 'Learner' : 'Tutor'}: ${t.text}`);
      if (t.role === 'user') ui.you.textContent = `You: ${t.text}`;
      else ui.caption.textContent = t.text;
    });
    agent.on('error', (err) => showError(err.message));
    agent.on('closed', () => { if (client) stop('The voice connection closed.'); });

    await client.connect();
    mic = await startMicrophone((pcm) => {
      if (!muted) agent?.sendAudio(pcm);
      else if (agent?.continuousAudio) agent.sendAudio(new Uint8Array(pcm.length)); // silence keeps GPT-Live in step
    });
    await agent.connect({ token: s.openai.token, model: s.openai.model, voice: s.openai.voice, inputSampleRate: 16000, accessCode });

    ui.stage.classList.add('in-call');
    ui.stop.disabled = false; ui.mic.disabled = false; ui.input.disabled = false;
    setStatus('Listening…', 'live');
    startedAt = Date.now();
    tick = setInterval(updateTimer, 1000);
    updateTimer();
  } catch (err) {
    console.error(err);
    showError(/Permission|NotAllowed/i.test(err.name + err.message)
      ? 'Microphone access was blocked. Allow the microphone for this site and try again.'
      : err.message);
    stop();
  }
}

function stop(reason) {
  clearInterval(tick);
  try { unbind?.(); } catch {}
  try { mic?.stop(); } catch {}
  try { agent?.close(); } catch {}
  const c = client;
  client = null; agent = null; mic = null; unbind = null;
  c?.close().catch(() => {});
  ui.video.srcObject = null; ui.audio.srcObject = null;
  ui.stage.classList.remove('live', 'in-call');
  ui.stage.dataset.speaking = false;
  ui.start.disabled = false; ui.stop.disabled = true; ui.mic.disabled = true; ui.input.disabled = true;
  muted = false; ui.mic.textContent = 'Mute mic'; ui.mic.classList.remove('off');
  setStatus(reason || 'Ready', 'idle');
  ui.timer.textContent = '';
}

function updateTimer() {
  const s = Math.floor((Date.now() - startedAt) / 1000);
  ui.timer.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function setStatus(text, mode) { ui.status.textContent = text; ui.status.dataset.mode = mode; }
function showError(msg) { ui.error.textContent = msg; ui.error.hidden = false; }
function hideError() { ui.error.hidden = true; }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

ui.start.onclick = start;
ui.stop.onclick = () => stop('Lesson ended');
ui.clear.onclick = clearBoard;
ui.mic.onclick = () => {
  muted = !muted;
  ui.mic.textContent = muted ? 'Unmute mic' : 'Mute mic';
  ui.mic.classList.toggle('off', muted);
};
ui.form.onsubmit = (e) => {
  e.preventDefault();
  const text = ui.input.value.trim();
  if (!text || !agent) return;
  agent.sendText(text);
  history.push(`Learner: ${text}`);
  ui.you.textContent = `You: ${text}`;
  ui.input.value = '';
};
window.addEventListener('beforeunload', () => stop());

// For testing the board without a live session (open the console and call it).
window.tutorBoard = { handleTool, showCode, showFrame, addCard, clearBoard };
