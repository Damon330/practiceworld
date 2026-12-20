import { createClient } from '@keyframelabs/sdk';
import { bindAgentToSession, startMicrophone } from '@keyframelabs/elements';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';
import { TutorAgent } from './tutor-agent.js';
import { LiveTutorAgent } from './live-agent.js';
import { Whiteboard } from './whiteboard.js';
import { makeDraggable } from './ada-bubble.js';

const $ = (id) => document.getElementById(id);
const ui = {
  app: $('app'), ada: $('ada'), video: $('avatar-video'), audio: $('avatar-audio'),
  start: $('start-btn'), stop: $('stop-btn'), mic: $('mic-btn'),
  status: $('status'), timer: $('timer'), caption: $('caption'), you: $('you-said'),
  lessonTitle: $('lesson-title'),
  wb: $('whiteboard'), boardEmpty: $('board-empty'), boardLoading: $('board-loading'), boardLoadingText: $('board-loading-text'), boardClear: $('board-clear'),
  steps: $('steps'), stepCount: $('step-count'), stepTitle: $('step-title'), stepDots: $('step-dots'),
  panel: $('panel'), panelBtn: $('panel-btn'), panelClose: $('panel-close'), panelCount: $('panel-count'),
  board: $('board'), cardsEmpty: $('board-empty-cards'), clear: $('clear-btn'),
  form: $('ask-form'), input: $('ask-input'), error: $('error'),
};

let client = null, agent = null, mic = null, unbind = null;
let muted = false, startedAt = 0, tick = null, starting = false;
const history = []; // recent conversation lines, sent as context to the generators

const whiteboard = new Whiteboard(ui.wb);
makeDraggable(ui.ada);

// ---------- Server calls (with the optional access code) ----------
let accessCode = sessionStorage.getItem('accessCode') || '';
function askCode(attempt) {
  const code = prompt(attempt ? 'That code was wrong. Enter the access code:' : 'Enter the access code to use the tutor:');
  if (code === null) throw new Error('An access code is needed to use the tutor.');
  accessCode = code.trim();
  sessionStorage.setItem('accessCode', accessCode);
}
async function post(path, body, signal) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(path, {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', 'X-Access-Code': accessCode },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status !== 401) return r;
    const data = await r.clone().json().catch(() => ({}));
    if (data.error !== 'access_code') return r;
    askCode(attempt);
  }
  throw new Error('Wrong access code.');
}
async function api(path, body) {
  const r = await post(path, body);
  return { r, data: await r.json().catch(() => ({})) };
}

// ---------- Side panel: notes, code, animations ----------
let unseen = 0;
function setPanel(open) {
  ui.app.dataset.panel = open ? 'open' : 'closed';
  ui.panelBtn.setAttribute('aria-expanded', String(open));
  if (open) { unseen = 0; ui.panelCount.hidden = true; }
}
function addCard(kind, title) {
  ui.cardsEmpty.hidden = true;
  const card = document.createElement('article');
  card.className = `card card-${kind}`;
  card.innerHTML = `<header><span class="tag">${{ note: 'Note', code: 'Code', animation: 'Animation', diagram: 'Diagram' }[kind]}</span><h3></h3><div class="actions"></div></header><div class="body"></div>`;
  card.querySelector('h3').textContent = title || '';
  ui.board.appendChild(card);
  if (ui.app.dataset.panel !== 'open') {
    if (innerWidth > 900) setPanel(true);
    else { ui.panelCount.textContent = String(++unseen); ui.panelCount.hidden = false; }
  }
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
    if (!r.ok) throw new Error(data.error || data.message || `HTTP ${r.status}`);
    card.classList.remove('pending');
    if (kind === 'code') showCode(card, data);
    else showFrame(card, data.html);
    requestAnimationFrame(() => card.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    agent?.notify(`The ${kind} "${title}" is now in the side panel. Briefly point the learner to it and explain what to notice.`, true);
  } catch (err) {
    card.classList.remove('pending');
    card.classList.add('failed');
    card.querySelector('.body').innerHTML = `<div class="making">Couldn't make this: ${escapeHtml(err.message)}</div>`;
    agent?.notify(`Making the ${kind} "${title}" failed (${err.message}). Apologise briefly and explain it in words instead.`, true);
  }
}

function clearCards() {
  ui.board.querySelectorAll('.card').forEach((c) => c.remove());
  ui.cardsEmpty.hidden = false;
}

// ---------- Whiteboard lessons ----------
// A lesson is planned on the server (gpt-6-luna) and streamed step by step. Each
// step is drawn while Ada says it in her own words; the next step waits for her.
let lessonRun = 0, lessonAbort = null;

function boardShown(on) {
  ui.boardEmpty.hidden = on;
  ui.boardClear.hidden = !on;
}

function renderSteps(current, known, done) {
  ui.steps.hidden = known === 0;
  ui.stepDots.replaceChildren(...Array.from({ length: known }, (_, i) => {
    const d = document.createElement('i');
    if (i < current) d.className = 'done';
    if (i === current) d.className = 'now';
    return d;
  }));
  ui.stepCount.textContent = current >= 0 ? `Step ${current + 1}${done ? ` of ${known}` : ''}` : '';
}

function stopLesson() {
  lessonRun++;
  lessonAbort?.abort();
  lessonAbort = null;
  ui.boardLoading.hidden = true;
}

function clearWhiteboard() {
  stopLesson();
  whiteboard.clear();
  boardShown(false);
  ui.steps.hidden = true;
  ui.lessonTitle.textContent = 'Your personal tutor, Ada';
}

/** Wait until Ada has spoken (a turn started and ended), with sensible time limits. */
function waitForAda(run, { startWithin = 7000, max = 30000 } = {}) {
  if (!agent) return new Promise((r) => setTimeout(r, 0));
  return new Promise((resolve) => {
    let spoke = false;
    const done = () => { clearTimeout(t1); clearTimeout(t2); clearInterval(poll); agent?.off('turnStart', onStart); agent?.off('turnEnd', onEnd); resolve(); };
    const onStart = () => { spoke = true; clearTimeout(t1); };
    const onEnd = () => { if (spoke) done(); };
    agent.on('turnStart', onStart);
    agent.on('turnEnd', onEnd);
    const t1 = setTimeout(() => { if (!spoke) done(); }, startWithin);
    const t2 = setTimeout(done, max);
    const poll = setInterval(() => { if (run !== lessonRun || !agent) done(); }, 250);
  });
}

async function teachOnWhiteboard(topic, { context } = {}) {
  stopLesson();
  const run = lessonRun;
  const abort = new AbortController();
  lessonAbort = abort;
  whiteboard.clear();
  boardShown(true);
  ui.boardLoadingText.textContent = 'Ada is planning the lesson…';
  ui.boardLoading.hidden = false;
  renderSteps(-1, 0, false);

  const queue = [];
  let finished = false, failed = null, wake = null;
  const notifyQueue = () => { wake?.(); wake = null; };

  // Producer: read the NDJSON stream into the queue.
  (async () => {
    try {
      const r = await post('/api/whiteboard', { topic, context: context || history.slice(-8).join('\n') }, abort.signal);
      if (!r.ok || !r.body) {
        const data = await r.json().catch(() => ({}));
        throw new Error(data.error || data.message || `HTTP ${r.status}`);
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line) continue;
          let msg; try { msg = JSON.parse(line); } catch { continue; }
          if (run !== lessonRun) return;
          if (msg.type === 'title') ui.lessonTitle.textContent = msg.title;
          else if (msg.type === 'step') { queue.push(msg); notifyQueue(); }
          else if (msg.type === 'error') failed = msg.error;
        }
      }
    } catch (err) {
      if (err.name !== 'AbortError') failed = err.message;
    }
    finished = true;
    notifyQueue();
  })();

  // Consumer: play steps in order.
  let index = 0;
  for (;;) {
    if (run !== lessonRun) return;
    if (index >= queue.length) {
      if (finished) break;
      if (index > 0) { ui.boardLoadingText.textContent = 'Preparing the next step…'; ui.boardLoading.hidden = false; }
      await new Promise((r) => { wake = r; });
      continue;
    }
    ui.boardLoading.hidden = true;
    const step = queue[index];
    renderSteps(index, Math.max(queue.length, index + 1), finished);
    ui.stepTitle.textContent = step.title;
    if (agent) {
      agent.notify(`Board step ${index + 1}: "${step.title}". ${step.say}\nSay this to the learner now, in your own words, in 1-2 short sentences, while it is drawn. Do not add anything else.`, true);
    } else {
      ui.caption.textContent = step.say; // no live session (testing): show the narration
    }
    const drawing = whiteboard.playOps(step.ops);
    const speaking = agent ? waitForAda(run) : new Promise((r) => setTimeout(r, Math.max(1500, step.say.length * 45)));
    await Promise.all([drawing, speaking]);
    if (run !== lessonRun) return;
    index++;
    await new Promise((r) => setTimeout(r, 350));
  }

  ui.boardLoading.hidden = true;
  if (failed && index === 0) {
    boardShown(!whiteboard.isEmpty);
    showError(`Couldn't draw the lesson: ${failed}`);
    agent?.notify(`The whiteboard lesson failed (${failed}). Apologise briefly and explain it in words instead.`, true);
    return;
  }
  renderSteps(index - 1, index, true);
  ui.stepCount.textContent = `Done · ${index} steps`;
  if (lessonAbort === abort) lessonAbort = null;
}

// Called by the agent for every tool call except set_emotion.
// It must answer quickly, so slow work runs in the background.
function handleTool(name, args) {
  switch (name) {
    case 'teach_on_whiteboard':
      if (!args.topic) return { error: 'topic is required' };
      teachOnWhiteboard(String(args.topic));
      return { ok: true, status: 'The whiteboard lesson is being planned. Its steps will arrive as "Board step" messages. Say one short line now, such as "Let me draw this for you."' };
    case 'write_on_board': writeNote(args); return { ok: true, shown: 'in the side panel' };
    case 'create_visual':
      if (!['code', 'animation', 'diagram'].includes(args.kind)) return { error: 'kind must be code, animation or diagram' };
      createVisual(args);
      return { ok: true, status: 'Being made now. It appears in the side panel in a few seconds; keep talking meanwhile.' };
    case 'clear_board': clearWhiteboard(); return { ok: true };
    default: return { error: `Unknown tool ${name}` };
  }
}

// ---------- Session ----------
async function start() {
  if (starting || client) return;
  starting = true;
  hideError();
  setStatus('Connecting…', 'busy');
  ui.start.disabled = true;
  try {
    const { r, data: s } = await api('/api/session');
    if (!r.ok) throw new Error(s.error || s.message || `HTTP ${r.status}`);

    client = createClient({
      serverUrl: s.sessionDetails.server_url,
      participantToken: s.sessionDetails.participant_token,
      agentIdentity: s.sessionDetails.agent_identity,
      onVideoTrack: (track) => {
        ui.video.srcObject = new MediaStream([track]);
        ui.video.play().catch(() => {});
        ui.ada.dataset.live = 'true';
      },
      onAudioTrack: (track) => {
        ui.audio.srcObject = new MediaStream([track]);
        ui.audio.play().catch(() => {});
      },
      onAgentStateChange: (state) => {
        ui.ada.dataset.speaking = String(state === 'speaking');
        if (client) setStatus(state === 'speaking' ? 'Ada is speaking' : 'Listening', state === 'speaking' ? 'speaking' : 'live');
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
      if (history.length > 40) history.shift();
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

    ui.start.hidden = true; ui.start.disabled = false;
    ui.stop.hidden = false; ui.mic.disabled = false; ui.input.disabled = false;
    ui.input.placeholder = 'Ask Ada anything, or name a topic to learn…';
    setStatus('Listening', 'live');
    startedAt = Date.now();
    tick = setInterval(updateTimer, 1000);
    ui.timer.hidden = false;
    updateTimer();
  } catch (err) {
    console.error(err);
    showError(/Permission|NotAllowed/i.test(err.name + err.message)
      ? 'Microphone access was blocked. Allow the microphone for this site and try again.'
      : err.message);
    stop();
  } finally {
    starting = false;
  }
}

function stop(reason) {
  clearInterval(tick);
  stopLesson();
  try { unbind?.(); } catch {}
  try { mic?.stop(); } catch {}
  try { agent?.close(); } catch {}
  const c = client;
  client = null; agent = null; mic = null; unbind = null;
  c?.close().catch(() => {});
  ui.video.srcObject = null; ui.audio.srcObject = null;
  ui.ada.dataset.live = 'false';
  ui.ada.dataset.speaking = 'false';
  ui.start.hidden = false; ui.start.disabled = false;
  ui.stop.hidden = true; ui.mic.disabled = true; ui.input.disabled = true;
  ui.input.placeholder = 'Start a lesson to talk to Ada…';
  muted = false; ui.mic.classList.remove('off'); ui.mic.setAttribute('aria-label', 'Mute microphone');
  setStatus(reason || 'Ready', 'idle');
  ui.timer.hidden = true;
}

function updateTimer() {
  const s = Math.floor((Date.now() - startedAt) / 1000);
  ui.timer.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function setStatus(text, mode) { ui.status.querySelector('b').textContent = text; ui.status.dataset.mode = mode; }
let errorTimer = null;
function showError(msg) {
  ui.error.textContent = msg;
  ui.error.hidden = false;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(hideError, 9000);
}
function hideError() { ui.error.hidden = true; }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

function askAda(text) {
  if (!agent) return;
  agent.sendText(text);
  history.push(`Learner: ${text}`);
  ui.you.textContent = `You: ${text}`;
}

// ---------- Wiring ----------
ui.start.onclick = start;
ui.stop.onclick = () => stop('Lesson ended');
ui.clear.onclick = clearCards;
ui.boardClear.onclick = clearWhiteboard;
ui.panelBtn.onclick = () => setPanel(ui.app.dataset.panel !== 'open');
ui.panelClose.onclick = () => setPanel(false);
ui.error.onclick = hideError;
ui.mic.onclick = () => {
  muted = !muted;
  ui.mic.classList.toggle('off', muted);
  ui.mic.setAttribute('aria-label', muted ? 'Unmute microphone' : 'Mute microphone');
  ui.mic.title = muted ? 'Unmute microphone' : 'Mute microphone';
};
ui.form.onsubmit = (e) => {
  e.preventDefault();
  const text = ui.input.value.trim();
  if (!text || !agent) return;
  askAda(text);
  ui.input.value = '';
};
document.querySelectorAll('.chip[data-topic]').forEach((chip) => {
  chip.onclick = async () => {
    const topic = chip.dataset.topic;
    if (!agent) await start();
    if (agent) askAda(`Teach me: ${topic}`);
  };
});
window.addEventListener('beforeunload', () => stop());

// For testing without a live session (open the console and call these).
window.tutorBoard = { handleTool, teachOnWhiteboard, whiteboard, showCode, showFrame, addCard, clearCards, clearWhiteboard };
