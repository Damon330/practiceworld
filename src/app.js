import { Jobs, toolError, courseFocus } from '../lib/classroom.js';
import { teachFrame, controlFrame } from './presentation.js';
import { createClient } from '@keyframelabs/sdk';
import { bindAgentToSession, startMicrophone } from '@keyframelabs/elements';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';
import { TutorAgent } from './tutor-agent.js';
import { LiveTutorAgent, checkVoiceRelay } from './live-agent.js';
import { Whiteboard } from './whiteboard.js';
import { makeDraggable } from './ada-bubble.js';

import { init, plan, home } from './library.js';
import { lessonText } from './material.js';
import { save } from './storage.js';
import { showReview } from './review.js';
import { Lesson } from './lesson.js';
import { $, escapeHtml, icon, icons, post, api, showError, accessCode } from './ui.js';
const ui = {
  app: $('app'),
  ada: $('ada'),
  video: $('avatar-video'),
  audio: $('avatar-audio'),
  start: $('start-btn'),
  stop: $('stop-btn'),
  mic: $('mic-btn'),
  status: $('status'),
  timer: $('timer'),
  caption: $('caption'),
  you: $('you-said'),
  lessonTitle: $('lesson-title'),
  wb: $('whiteboard'),
  boardEmpty: $('board-empty'),
  boardLoading: $('board-loading'),
  boardLoadingText: $('board-loading-text'),
  boardClear: $('board-clear'),
  steps: $('steps'),
  stepCount: $('step-count'),
  stepTitle: $('step-title'),
  stepDots: $('step-dots'),
  panel: $('panel'),
  panelBtn: $('panel-btn'),
  panelClose: $('panel-close'),
  panelCount: $('panel-count'),
  board: $('board'),
  cardsEmpty: $('board-empty-cards'),
  clear: $('clear-btn'),
  error: $('error'),
};

let client = null,
  agent = null,
  mic = null,
  unbind = null;
let muted = false,
  startedAt = 0,
  tick = null,
  starting = false;
const history = []; // recent conversation lines, sent as context to the generators

const whiteboard = new Whiteboard(ui.wb);
const positionAda = makeDraggable(ui.ada);
const jobs = new Jobs();
const presentation = $('presentation');
let previousDisplay,
  displayPaused = false;
function surface(kind, intro = false) {
  ui.app.dataset.surface = kind;
  $('dismiss').hidden = !!course || kind === 'voice';
  presentation.hidden = true;
  presentation.replaceChildren();
  ui.boardClear.hidden = kind !== 'board';
  if (!intro) ui.boardEmpty.hidden = true;
  positionAda(kind === 'voice' ? (intro ? 'intro' : 'voice') : 'bubble');
}
function cardFor(kind, title) {
  const card = document.createElement('article');
  card.className = 'card card-' + kind;
  card.innerHTML =
    '<header><span class="tag"></span><h3></h3><div class="actions"></div></header><div class="body"></div>';
  card.querySelector('.tag').textContent = kind;
  card.querySelector('h3').textContent = title || '';
  return card;
}
function presentDisplay(item) {
  const { kind, title, data } = item;
  surface(kind);
  ui.lessonTitle.textContent = title;
  const card = cardFor(kind, title);
  presentation.hidden = false;
  presentation.append(card);
  if (kind === 'code') showCode(card, data);
  else showFrame(card, data.html);
  displayPaused = false;
  if (paused) playback('pause');
}
function playback(action) {
  const frame = presentation.querySelector('iframe');
  if (!controlFrame(frame, action)) return false;
  if (['pause', 'play', 'replay'].includes(action)) displayPaused = action === 'pause';
  const toggle = presentation.querySelector('[data-playback]');
  if (toggle) toggle.textContent = displayPaused ? 'Play' : 'Pause';
  return true;
}
function cancelQuick() {
  jobs.cancel('display');
  active?.stop();
  active = null;
  lesson = {};
  ui.steps.hidden = true;
  loading('');
  whiteboard.clear();
}
function returnToAda() {
  if (course) return;
  cancelQuick();
  surface('voice');
  ui.lessonTitle.textContent = 'Quick lesson';
  setPanel(false);
  agent?.notify('The learner is back in conversation mode. No display is open.');
}
$('dismiss').onclick = returnToAda;
function presentStep(item) {
  if (item.emotion) agent?.react?.(item.emotion);
  if (!course) return;
  if (item.display === 'code' && item.code) {
    presentDisplay({ kind: 'code', title: item.title, data: { language: 'plaintext', code: item.code } });
  } else
    surface(
      item.display === 'voice'
        ? 'voice'
        : item.display === 'diagram'
          ? 'diagram'
          : item.display === 'animation'
            ? 'animation'
            : 'board',
    );
}

// ---------- Side panel: notes, code, animations ----------
let unseen = 0;
function setPanel(open) {
  ui.app.dataset.panel = open ? 'open' : 'closed';
  ui.panelBtn.setAttribute('aria-expanded', String(open));
  if (open) {
    unseen = 0;
    ui.panelCount.hidden = true;
  }
}
function selectCards(category) {
  for (const tab of $('tabs').children)
    tab.setAttribute('aria-pressed', String(category === tab.dataset.kind));
  let count = 0;
  for (const card of ui.board.querySelectorAll('.card')) {
    card.hidden = category !== card.dataset.kind;
    if (!card.hidden) count++;
  }
  ui.cardsEmpty.hidden = !!count;
  ui.cardsEmpty.textContent = {
    note: 'Ada’s lesson notes will appear here.',
    code: 'Ask Ada for a code example.',
    visual: 'Ask Ada to show a diagram or animation.',
  }[category];
}
for (const tab of $('tabs').children) tab.onclick = () => selectCards(tab.dataset.kind);
function addCard(kind, title) {
  const card = document.createElement('article');
  card.className = `card card-${kind}`;
  card.innerHTML = `<header><span class="tag">${{ note: 'Note', code: 'Code', animation: 'Animation', diagram: 'Diagram' }[kind]}</span><h3></h3><div class="actions"></div></header><div class="body"></div>`;
  card.querySelector('h3').textContent = title || '';
  card.dataset.kind = ['note', 'code'].includes(kind) ? kind : 'visual';
  ui.board.appendChild(card);
  selectCards(card.dataset.kind);
  if (ui.app.dataset.panel !== 'open') {
    if (innerWidth > 900) setPanel(true);
    else {
      ui.panelCount.textContent = String(++unseen);
      ui.panelCount.hidden = false;
    }
  }
  requestAnimationFrame(() => card.scrollIntoView({ behavior: 'auto', block: 'start' }));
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
  frame.srcdoc = teachFrame(html);
  frame.addEventListener('load', () => {
    if (paused || displayPaused || matchMedia('(prefers-reduced-motion: reduce)').matches) playback('pause');
  });
  body.appendChild(frame);
  if (card.classList.contains('card-animation') || card.classList.contains('card-simulation')) {
    addAction(card, 'Back', () => playback('back'));
    const toggle = addAction(card, 'Pause', () => playback(displayPaused ? 'play' : 'pause'));
    toggle.dataset.playback = 'true';
    addAction(card, 'Next', () => playback('next'));
  }
  addAction(card, 'Replay', () => playback('replay'));
  addAction(card, 'Full screen', () => body.requestFullscreen?.());
}

function addAction(card, label, fn) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'mini';
  b.textContent = label;
  b.onclick = () => fn(b);
  card.querySelector('.actions').appendChild(b);
  return b;
}

async function createVisual({ kind, title, request }, signal) {
  const { r, data } = await api(
    '/api/generate',
    { kind, request, context: history.slice(-8).join('\n') },
    signal,
  );
  signal.throwIfAborted();
  if (!r.ok || !(kind === 'code' ? data.code : data.html)) throw Error('Display unavailable');
  loading('');
  const item = { kind, title: title || kind, data };
  previousDisplay = item;
  presentDisplay(item);
  const card = cardFor(kind, item.title);
  card.dataset.kind = kind === 'code' ? 'code' : 'visual';
  ui.board.append(card);
  selectCards(card.dataset.kind);
  addAction(card, 'Show', () => {
    cancelQuick();
    setPanel(false);
    previousDisplay = item;
    presentDisplay(item);
  });
  agent?.notify(
    'The ' +
      kind +
      ' is now on the main display. Explain what to notice without repeating previous material.',
    !paused,
  );
}
function clearCards() {
  ui.board.querySelectorAll('.card').forEach((c) => c.remove());
  selectCards('note');
}

// ---------- Whiteboard lessons ----------
// A lesson is planned on the server (gpt-6-luna) and streamed step by step. Each
// step is drawn while Ada says it in her own words; the next step waits for her.
function boardShown(on) {
  ui.boardEmpty.hidden = on;
  ui.boardClear.hidden = !on;
}

function renderSteps(current, known, done) {
  ui.steps.hidden = known === 0;
  ui.stepDots.replaceChildren(
    ...Array.from({ length: known }, (_, i) => {
      const d = document.createElement('i');
      if (i < current) d.className = 'done';
      if (i === current) d.className = 'now';
      return d;
    }),
  );
  ui.stepCount.textContent = current >= 0 ? `Step ${current + 1}${done ? ` of ${known}` : ''}` : '';
}

function complete() {
  showReview(course, lesson, enter, back);
}

let listening = false,
  course,
  lesson = {},
  active,
  connection,
  paused = false,
  limit;
function setStatus(text, mode = 'idle') {
  ui.status.querySelector('b').textContent = text;
  ui.status.dataset.mode = mode;
}
function loading(text) {
  ui.boardLoadingText.textContent = text;
  ui.boardLoading.hidden = !text;
}
function persist() {
  if (!course) return;
  course.updated = Date.now();
  return save(course).catch(() => showError('Could not save progress. Check available browser storage.'));
}
function clearWhiteboard() {
  whiteboard.clear();
  ui.boardClear.hidden = true;
}
function teachOnWhiteboard(topic, { context = '' } = {}) {
  if (active) return;
  surface(course ? 'voice' : 'board');
  if (!course) boardShown(true);
  if (!lesson.session) lesson.session = { topic, steps: [], index: 0, finished: false };
  persist();
  agent?.notify(
    'You are teaching ' +
      topic +
      '. Follow the Board step messages. Wait for Follow-up messages when interrupted.',
  );
  active = new Lesson({
    agent,
    board: whiteboard,
    session: lesson.session,
    curriculum: course ? courseFocus(course, lesson) : null,
    present: presentStep,
    finished: () => {
      active.detach();
      active = null;
      ui.steps.hidden = true;
      agent?.notify(
        'Demonstration finished. Return to open conversation. Keep this drawing until dismissed.',
      );
    },
    context,
    update: persist,
    loading,
    title: (title) => (ui.lessonTitle.textContent = course ? lesson.title : title),
    step: (i, length, finished, title) => {
      renderSteps(i, length, finished);
      ui.stepTitle.textContent = title;
      ui.boardClear.hidden = false;
      if (active.checking) setStatus('Answer aloud', 'live');
    },
    caption: (text) => (ui.caption.textContent = text),
    complete: (result) => {
      lesson.result = result;
      persist();
      stop();
      complete();
    },
    fail: (message) => {
      if (course) return stop(message);
      returnToAda();
      showError(message);
      agent?.notify('The drawing was unavailable. Explain in words.', true);
    },
  });
  if (paused) active.pause(true);
  return active.run();
}
function handleTool(name, args = {}) {
  const problem = toolError(name, args, course);
  if (problem) return { error: problem };
  if (name === 'get_classroom_state')
    return {
      surface: ui.app.dataset.surface,
      title: ui.lessonTitle.textContent,
      curriculum: course ? courseFocus(course, lesson) : null,
      step: ui.steps.hidden ? null : ui.stepTitle.textContent,
      pending: jobs.pending,
      paused: paused || displayPaused,
      previous: previousDisplay?.kind,
      notes: ui.app.dataset.panel === 'open',
    };
  if (name === 'control_display') {
    if (args.action === 'conversation') returnToAda();
    else if (args.action === 'previous') {
      if (!previousDisplay) return { error: 'No saved display' };
      cancelQuick();
      presentDisplay(previousDisplay);
    } else if (!playback(args.action)) return { error: 'No animation is open' };
    return { ok: true, surface: ui.app.dataset.surface };
  }
  if (name === 'teach_on_whiteboard') {
    if (!args.topic) return { error: 'Topic required' };
    cancelQuick();
    const first = listening;
    teachOnWhiteboard(String(args.topic), { context: history.slice(-8).join('\n') });
    active.skipInitial = first;
    return { ok: true, status: 'Preparing the requested illustration. Wait for board steps.' };
  }
  if (name === 'create_visual') {
    cancelQuick();
    surface('voice');
    loading('Preparing ' + args.kind + '…');
    $('dismiss').hidden = false;
    return jobs.start(
      'display',
      (signal) => createVisual(args, signal),
      () => {
        returnToAda();
        showError('That display couldn’t load. You can keep talking to Ada.');
        agent?.notify('The display could not be prepared. Explain briefly in words instead.', true);
      },
    );
  }
  if (name === 'write_on_board') writeNote(args);
  else if (name === 'clear_board') returnToAda();
  else return { error: 'Unknown tool' };
  return { ok: true };
}
function transcript({ role, text }) {
  if (role === 'user') {
    if (active) active.listening(false);
    listening = false;
  }
  if (!text || paused) return;
  history.push((role === 'user' ? 'Learner: ' : 'Tutor: ') + text);
  if (history.length > 40) history.shift();
  if (role !== 'user') {
    ui.caption.textContent = text;
    if (active?.presenting && !active.interrupted) {
      const step = lesson.session.steps[lesson.session.index];
      if (step) step.caption = text;
    }
    return;
  }
  ui.you.textContent = 'You: ' + text;
  if (active) {
    if (active.skipInitial) {
      active.skipInitial = false;
      return;
    }
    if (!course) {
      active.detach();
      active.controller.abort();
      whiteboard.token++;
      whiteboard.hidePen();
      active = null;
      loading('');
      ui.steps.hidden = true;
      return;
    }
    active.input(text);
  }
}
function controls() {
  ui.mic.classList.toggle('off', muted);
  ui.mic.setAttribute('aria-label', muted ? 'Unmute microphone' : 'Mute microphone');
  ui.mic.title = ui.mic.getAttribute('aria-label');
  ui.mic.innerHTML = icon(muted ? 'mic-off' : 'mic');
  ui.mic.disabled = paused || !agent;
  $('pause').innerHTML = paused ? icon('play') + 'Resume' : icon('pause') + 'Pause';
  $('pause').disabled = !agent;
  ui.audio.muted = paused;
  icons();
}
function showIntro(reason) {
  surface('voice', true);
  boardShown(false);
  ui.steps.hidden = true;
  loading('');
  ui.caption.textContent = ui.you.textContent = '';
  $('intro').textContent = reason ? 'Let’s pick this up' : 'Hi, I’m Ada!';
  $('welcome').textContent = reason || lesson.title || 'What shall we learn?';
  $('hint').textContent = lesson.session
    ? 'Continue from step ' +
      (lesson.session.index + 1) +
      ' · ' +
      (lesson.session.title || lesson.title || lesson.session.topic)
    : lesson.goal || (course ? 'Start when you’re ready.' : 'Start the lesson and tell me a topic out loud.');
  ui.start.innerHTML = icon('mic') + (lesson.session ? 'Continue lesson' : 'Start lesson');
  $('mic-tip').textContent = 'Allow microphone access when prompted.';
  ui.start.hidden = false;
  ui.start.disabled = false;
  ui.stop.hidden = true;
  ui.timer.hidden = true;
  setStatus('Ready');
  controls();
}
function enter(c, l) {
  course = c;
  lesson = l || {};
  if (lesson.result) return complete();
  $('pages').hidden = true;
  ui.app.hidden = false;
  scrollTo(0, 0);
  history.length = 0;
  clearCards();
  setPanel(false);
  unseen = 0;
  ui.panelCount.hidden = true;
  $('crumb').textContent = c ? c.title + ' · Lesson ' + (c.lessons.indexOf(l) + 1) : 'Avatar Tutor';
  ui.lessonTitle.textContent = l?.title || 'Quick lesson';
  showIntro();
}
function stop(reason) {
  connection?.abort();
  connection = null;
  starting = false;
  clearInterval(tick);
  jobs.clear();
  previousDisplay = null;
  active?.stop();
  active = null;
  whiteboard.clear();
  const old = client;
  client = null;
  try {
    unbind?.();
  } catch {}
  try {
    mic?.stop();
  } catch {}
  try {
    agent?.close();
  } catch {}
  agent = mic = unbind = null;
  old?.close().catch(() => {});
  $('play-media').hidden = true;
  ui.video.srcObject = ui.audio.srcObject = null;
  displayPaused = false;
  ui.ada.dataset.live = ui.ada.dataset.speaking = 'false';
  listening = paused = muted = false;
  setPanel(false);
  if (!course) lesson = {};
  if (lesson) showIntro(reason);
}
function timer() {
  const seconds = Math.max(0, Math.ceil((startedAt + limit - Date.now()) / 1000));
  ui.timer.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' left';
  if (!seconds) stop('Session time is up');
}
function connectionFailure(heading, detail) {
  stop(heading);
  $('intro').textContent = 'Let’s try again';
  $('hint').textContent = detail;
  $('mic-tip').textContent = '';
  ui.start.textContent = 'Try again';
}

function sessionProblem(status, message) {
  if (/missing/i.test(message))
    return 'This server needs the avatar and voice settings. Open the configured local preview or check the server settings.';
  if (/401|unauthorized/i.test(message))
    return 'The avatar or voice service rejected the server credentials.';
  if (/concurrent|already active|simultaneous/i.test(message))
    return 'Close the other lesson first. Wait a moment for Ada to disconnect, then retry.';
  if (/quota|credits|balance|monthly/i.test(message))
    return 'The avatar service reports that its usage allowance has run out.';
  if (/403|persona/i.test(message))
    return 'The avatar service denied access. Check that this avatar is available on your plan.';
  if (/429|503|capacity/i.test(message))
    return 'The avatar service is busy. Close any other lesson, wait a minute and try again.';
  return 'Could not start an avatar session (HTTP ' + status + '). Check your connection and retry.';
}

async function playMedia() {
  const owner = connection;
  if (!owner) return;
  try {
    await Promise.all([ui.video, ui.audio].filter((el) => el.srcObject).map((el) => el.play()));
    if (connection === owner) $('play-media').hidden = true;
  } catch {
    if (connection === owner) showError('Allow video and sound for this site, then tap Play again.');
  }
}
$('play-media').onclick = playMedia;

async function start() {
  if (starting || client) return;
  starting = true;
  connection = new AbortController();
  const { signal } = connection;
  ui.error.hidden = true;
  ui.start.disabled = true;
  ui.stop.hidden = false;
  ui.stop.textContent = 'Cancel';
  const info = (msg) => {
    ui.start.textContent = msg;
    setStatus(msg, 'busy');
  };
  let slow,
    timeout,
    phase = 'access';
  const fail = (title, detail) => {
    if (!signal.aborted) connectionFailure(title, detail);
  };
  const fallback = () => {
    if (!signal.aborted) $('play-media').hidden = false;
  };
  const videoReady = () => {
    if (!signal.aborted && ui.video.videoWidth && ui.video.readyState >= 2) {
      ui.ada.dataset.live = 'true';
    }
  };
  try {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      return fail(
        'Microphone unavailable',
        'Open this page in Chrome or Edge over HTTPS, or use localhost on the computer running the app.',
      );
    }
    ui.video.muted = true;
    ui.video.playsInline = true;
    ui.video.addEventListener('playing', videoReady, { signal });
    ui.video.addEventListener('loadeddata', videoReady, { signal });
    info('Getting ready…');
    const access = await post('/api/access', {}, signal);
    if (!access.ok) throw Error('Cannot unlock lessons. Please retry.');
    signal.throwIfAborted();
    if ((await access.json()).live) {
      phase = 'relay';
      info('Checking voice connection…');
      await checkVoiceRelay(accessCode, signal);
      signal.throwIfAborted();
    }
    phase = 'microphone';
    info('Allow microphone');
    $('mic-tip').textContent =
      'Choose Allow in the browser microphone prompt. If it’s hidden, check the site controls beside the address bar.';
    const input = await startMicrophone((pcm) => {
      if (signal.aborted) return;
      if (!muted && !paused) agent?.sendAudio(pcm);
      else if (agent?.continuousAudio) agent.sendAudio(new Uint8Array(pcm.length));
    });
    if (signal.aborted) {
      input.stop();
      return;
    }
    mic = input;
    phase = 'session';
    info('Starting Ada…');
    $('mic-tip').textContent = 'Getting Ada’s video and voice ready. This can take up to 30 seconds.';
    slow = setTimeout(() => {
      if (!signal.aborted)
        $('mic-tip').textContent =
          'Still connecting. You can cancel and try again if your connection is slow.';
    }, 15000);
    timeout = setTimeout(() => {
      fail(
        'Connection timed out',
        'Ada’s ' + phase + ' didn’t connect. Check your internet connection and retry.',
      );
    }, 90000);
    const { r, data: s } = await api('/api/session', {}, signal);
    signal.throwIfAborted();
    if (!r.ok) return fail('Couldn’t start Ada', sessionProblem(r.status, s.error || ''));
    phase = 'video';
    info('Connecting video…');
    limit = Math.min(Number(s.maxMinutes) || 10, 5) * 60000;
    startedAt = Date.now();
    client = createClient({
      serverUrl: s.sessionDetails.server_url,
      participantToken: s.sessionDetails.participant_token,
      agentIdentity: s.sessionDetails.agent_identity,
      onVideoTrack: (track) => {
        if (signal.aborted) return;
        ui.video.srcObject = new MediaStream([track]);
        ui.video.play().then(videoReady).catch(fallback);
        track.addEventListener(
          'ended',
          () => {
            if (ui.video.srcObject?.getVideoTracks()[0] === track)
              fail('Video disconnected', 'Ada’s camera stream ended. Reconnect to continue.');
          },
          { signal },
        );
      },
      onAudioTrack: (track) => {
        if (signal.aborted) return;
        ui.audio.srcObject = new MediaStream([track]);
        ui.audio.play().catch(fallback);
      },
      onAgentStateChange: (state) => {
        if (signal.aborted || paused || starting) return;
        const speaking = state === 'speaking';
        ui.ada.dataset.speaking = String(speaking);
        setStatus(
          speaking ? 'Ada is speaking' : muted ? 'Muted' : active?.checking ? 'Answer aloud' : 'Listening',
          speaking ? 'speaking' : 'live',
        );
      },
      onClose: () => {
        if (starting)
          fail(
            'Video unavailable',
            'Could not join the avatar room. Check whether your network allows video calls.',
          );
        else if (!signal.aborted) stop('Session ended');
      },
      onError: () => {
        fail(
          'Video connection lost',
          'The avatar connection failed. Check your internet connection and retry.',
        );
      },
    });
    agent = s.openai.mode === 'live' ? new LiveTutorAgent(handleTool) : new TutorAgent(handleTool);
    unbind = bindAgentToSession(agent, client);
    agent.on('transcriptDelta', (d) => {
      if (!paused && !signal.aborted) ui.caption.textContent = d.fullText;
    });
    agent.on('transcript', (t) => {
      if (!signal.aborted) transcript(t);
    });
    agent.on('learnerStart', () => {
      if (signal.aborted || paused) return;
      listening = true;
      if (active && !active.skipInitial) active.listening(true);
    });
    agent.on('error', () => {
      if (!signal.aborted) showError('Voice connection interrupted. Try again if Ada stops responding.');
    });
    agent.on('closed', () => {
      if (!signal.aborted && !starting) stop('Voice session ended');
    });
    await client.connect();
    signal.throwIfAborted();
    phase = 'voice';
    info('Connecting voice…');
    await agent.connect({
      token: s.openai.token,
      model: s.openai.model,
      voice: s.openai.voice,
      inputSampleRate: 16000,
      accessCode,
      course: !!course,
    });
    signal.throwIfAborted();
    const videoTimeout = setTimeout(() => {
      if (ui.ada.dataset.live !== 'true')
        fail(
          'Video didn’t start',
          'Your browser received no playable video from Ada. Allow media playback and check that your network supports video calls.',
        );
    }, 25000);
    signal.addEventListener('abort', () => clearTimeout(videoTimeout), { once: true });
    ui.start.hidden = true;
    surface('voice');
    ui.stop.textContent = 'End lesson';
    ui.stop.hidden = false;
    ui.timer.hidden = false;
    $('mic-tip').textContent = 'Speak naturally. You can interrupt at any time.';
    $('hint').textContent = 'Say a topic out loud to begin.';
    controls();
    setStatus('Listening', 'live');
    tick = setInterval(timer, 1000);
    timer();
    if (!signal.aborted && course) {
      teachOnWhiteboard(lesson.session?.topic || lesson.title + ' — ' + lesson.goal, {
        context: course ? lessonText(course, lesson) : '',
      });
    }
  } catch (e) {
    if (signal.aborted) return;
    if (phase === 'relay') {
      fail(
        'Voice connection blocked',
        'The browser couldn’t reach the voice relay. No avatar session was started. Check your connection and retry.',
      );
    } else if (phase === 'microphone') {
      const reason =
        e.name === 'NotFoundError'
          ? 'No microphone was detected. Connect one and try again.'
          : e.name === 'NotReadableError'
            ? 'Another app may be using your microphone. Close it and try again.'
            : 'Allow microphone access in the site settings beside the address bar and in your device privacy settings.';
      fail('Microphone needed', reason);
    } else if (phase === 'voice') {
      fail('Voice couldn’t connect', 'The voice service did not start. Check your network and retry.');
    } else if (phase === 'video') {
      fail(
        'Video couldn’t connect',
        'Check your internet connection and allow video playback for this site.',
      );
    } else {
      fail(
        'Couldn’t connect',
        /access code|access cancelled/i.test(e.message)
          ? e.message
          : 'Check that the tutor server is running and try again.',
      );
    }
  } finally {
    clearTimeout(slow);
    clearTimeout(timeout);
    if (!signal.aborted) starting = false;
  }
}
function back() {
  stop();
  course ? plan(course) : home();
}
ui.start.onclick = start;
ui.stop.onclick = () => stop(starting ? 'Connection cancelled' : 'Lesson ended');
$('leave').onclick = back;
ui.panelBtn.onclick = () => setPanel(ui.app.dataset.panel !== 'open');
ui.panelClose.onclick = () => setPanel(false);
ui.clear.onclick = clearCards;
ui.boardClear.onclick = clearWhiteboard;
ui.mic.onclick = () => {
  muted = !muted;
  controls();
  setStatus(muted ? 'Muted' : 'Listening', 'live');
};
$('pause').onclick = () => {
  paused = !paused;
  active?.pause(paused);
  playback(paused ? 'pause' : 'play');
  ui.ada.dataset.speaking = 'false';
  controls();
  setStatus(paused ? 'Paused · timer runs' : muted ? 'Muted' : 'Listening', paused ? 'idle' : 'live');
};
$('cc').onclick = () => {
  const captions = document.querySelector('.captions');
  captions.hidden = !captions.hidden;
  $('cc').setAttribute('aria-pressed', String(!captions.hidden));
};
window.addEventListener('pagehide', () => stop());
window.addEventListener('unhandledrejection', (e) => {
  if (e.reason?.name !== 'AbortError')
    showError('Could not finish that action. Check your connection and browser storage.');
});
window.tutorBoard = {
  handleTool,
  teachOnWhiteboard,
  whiteboard,
  showCode,
  showFrame,
  addCard,
  clearCards,
  clearWhiteboard,
};
init(enter);
