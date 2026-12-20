// GPT-Live agent for the Keyframe avatar.
//
// GPT-Live is full duplex: it decides by itself when to speak, listen,
// backchannel and stop when interrupted. It doesn't call tools itself; it
// delegates to a backend model (Responses delegation, set up by the server
// relay in lib/live-relay.js), and that backend calls the board tools, which
// run here in the browser.
//
// GPT-Live sends no "reply finished" or "interrupted" events, so avatar turns
// are found from the audio itself: a turn ends after a short stretch without speech.
import { BaseAgent, EMOTIONS, resamplePcm, base64ToBytes, bytesToBase64 } from '@keyframelabs/elements';

const RATE = 24000;            // session audio: 24 kHz 16-bit mono PCM (what the avatar needs)
const BYTES_PER_MS = RATE * 2 / 1000;
const SILENCE_PEAK = 300;      // samples quieter than this (of 32768) count as silence
const TURN_GAP_MS = 650;       // no speech for this long ends the avatar's turn
const TRANSCRIPT_GAP_MS = 1200; // a pause this long closes a caption line

function relayUrl(code) {
  const url = new URL('/api/live', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('code', code || '');
  return url;
}

// Exercise the same browser and proxy route before allocating a paid avatar.
export function checkVoiceRelay(code, signal) {
  const url = relayUrl(code);
  url.pathname += '/check';
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const socket = new WebSocket(url);
    const timeout = setTimeout(fail, 8000);
    function finish(ok) {
      clearTimeout(timeout);
      signal.removeEventListener('abort', fail);
      socket.onclose = socket.onerror = socket.onmessage = null;
      socket.close();
      if (ok) resolve();
      else reject(new Error('Voice relay unreachable'));
    }
    function fail() { finish(false); }
    signal.addEventListener('abort', fail, {once:true});
    socket.onerror = socket.onclose = fail;
    socket.onmessage = event => finish(event.data === 'ready');
  });
}

export class LiveTutorAgent extends BaseAgent {
  agentName = 'LiveTutorAgent';
  continuousAudio = true; // GPT-Live wants a steady mic stream; send silence when muted

  /** @param {(name: string, args: object) => object} onToolCall returns the result sent back to the backend */
  constructor(onToolCall) {
    super();
    this.onToolCall = onToolCall;
    this.started = false;
    this.inTurn = false;
    this.turnStartedAt = 0;   // wall clock at the first chunk of the avatar turn
    this.turnAudioMs = 0;     // audio received in this turn
    this.userSpokeInTurn = false;
    this.turnTimer = null;
    this.assistantText = '';
    this.assistantTimer = null;
    this.userText = '';
    this.userTimer = null;
    this.calls = new Map();   // delegation_id -> results sent since the last continue
    this.seq = 0;
  }

  /** config: { inputSampleRate, url? } — the server relay holds the model, voice and key. */
  connect(config = {}) {
    if (this.ws) throw new Error('Already connected');
    this.inputSampleRate = config.inputSampleRate || 16000;
    const target = relayUrl(config.accessCode);
    target.searchParams.set('course', config.course ? '1' : '0');
    const url = config.url || target;
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
      this.timer = setTimeout(() => this.fail(new Error('Timed out starting the GPT-Live session (slow connection to OpenAI?)')), 60000);
      this.ws = new WebSocket(url);
      this.ws.onerror = () => this.fail(new Error('Could not connect to the voice relay (/api/live). Is the server running?'));
      this.ws.onclose = (e) => {
        this.fail(new Error(this.lastError || `The voice connection closed (${e.code}${e.reason ? ': ' + e.reason : ''})`));
        this.ws = null;
        this.clearTimers();
        this.setState('idle');
        this.emitClosed(e.code, e.reason);
      };
      this.ws.onmessage = (e) => this.handleMessage(e.data);
    });
  }

  fail(err) {
    clearTimeout(this.timer);
    if (this.pending) { const p = this.pending; this.pending = null; p.reject(err); }
  }

  handleParsedMessage(msg) {
    switch (msg.type) {
      case 'session.started':
        this.started = true;
        clearTimeout(this.timer);
        this.setState('listening');
        if (this.pending) { const p = this.pending; this.pending = null; p.resolve(); }
        break;

      case 'session.output_audio.delta':
        if (msg.delta) this.onAudio(base64ToBytes(msg.delta));
        break;

      case 'session.output_transcript.delta':
        if (!msg.delta) return;
        this.assistantText += msg.delta;
        this.events.emit('transcriptDelta', { role: 'assistant', delta: msg.delta, fullText: this.assistantText });
        clearTimeout(this.assistantTimer);
        this.assistantTimer = setTimeout(() => this.flushText('assistant'), TRANSCRIPT_GAP_MS);
        break;

      case 'session.input_transcript.delta':
        if (!msg.delta) return;
        if (!this.userText.trim() && msg.delta.trim()) this.events.emit('learnerStart', undefined);
        this.userText += msg.delta;
        if (this.inTurn && this.userText.trim().length > 2) this.userSpokeInTurn = true;
        clearTimeout(this.userTimer);
        this.userTimer = setTimeout(() => this.flushText('user'), TRANSCRIPT_GAP_MS);
        break;

      case 'response.event':
        this.onBackendEvent(msg.delegation_id, msg.event || {});
        break;

      case 'error': {
        const e = msg.error || {};
        const message = e.message || e.code || 'Unknown GPT-Live error';
        console.error('[LiveTutorAgent]', e);
        this.lastError = message;
        if (this.pending) this.fail(new Error(message));
        else this.events.emit('error', new Error(message));
        break;
      }

      case 'session.closed':
        console.log('[LiveTutorAgent] session closed:', msg.reason, msg.usage);
        break;
    }
  }

  // ---------- Voice → avatar ----------
  onAudio(pcm) {
    const speech = !isSilent(pcm);
    if (!this.inTurn) {
      if (!speech) return; // skip silence between turns
      this.inTurn = true;
      this.turnStartedAt = performance.now();
      this.turnAudioMs = 0;
      this.userSpokeInTurn = false;
      this.events.emit('turnStart', undefined);
      this.setState('speaking');
    }
    this.turnAudioMs += pcm.length / BYTES_PER_MS;
    this.emitAudio(pcm);
    if (speech) {
      clearTimeout(this.turnTimer);
      this.turnTimer = setTimeout(() => this.endTurn(), TURN_GAP_MS);
    }
  }

  endTurn() {
    clearTimeout(this.turnTimer);
    if (!this.inTurn) return;
    this.inTurn = false;
    clearTimeout(this.assistantTimer);
    this.flushText('assistant');
    // Audio arrives a little ahead of playback. If the learner spoke and Ada went
    // quiet while the avatar still had speech queued, she was cut off: drop the rest.
    const aheadMs = this.turnAudioMs - (performance.now() - this.turnStartedAt);
    if (this.userSpokeInTurn && aheadMs > 300) {
      this.events.emit('interrupted', undefined);
    } else {
      this.events.emit('audioEnd', undefined);
      this.events.emit('turnEnd', undefined);
    }
    this.setState('listening');
  }

  flushText(role) {
    const key = role === 'user' ? 'userText' : 'assistantText';
    const text = this[key].trim();
    this[key] = '';
    if (text) this.events.emit('transcript', { role, text });
  }

  // ---------- Backend (board tools) ----------
  react(emotion) {
    if (!EMOTIONS.includes(emotion)) return {error:'Unknown emotion'};
    this.events.emit('emotion', emotion);
    return {ok:true};
  }
  onBackendEvent(delegationId, ev) {
    if (ev.type === 'response.output_item.done' && ev.item?.type === 'function_call') {
      const { name, call_id: callId } = ev.item;
      let args = {};
      try { args = ev.item.arguments ? JSON.parse(ev.item.arguments) : {}; } catch { /* keep {} */ }
      let result;
      if (name === 'set_emotion') {
        const e = String(args.emotion || '').toLowerCase();
        result = this.react(e);
      } else {
        try { result = this.onToolCall(name, args) ?? { ok: true }; }
        catch (err) { result = { error: err.message }; }
      }
      this.send({ type: 'response.item.create', item: { type: 'function_call_output', call_id: callId, output: JSON.stringify(result) } });
      this.calls.set(delegationId, (this.calls.get(delegationId) || 0) + 1);
      return;
    }
    if (ev.type === 'response.completed' || ev.type === 'response.incomplete') {
      // All of this response's tool results are in: let the backend finish its reply.
      if (this.calls.get(delegationId)) {
        this.calls.delete(delegationId);
        this.send({ type: 'response.create' });
      }
      return;
    }
    if (ev.type === 'response.failed') {
      this.calls.delete(delegationId);
      const m = ev.response?.error?.message || 'unknown error';
      console.error('[LiveTutorAgent] board backend failed:', ev.response?.error);
      this.events.emit('error', new Error(`The board assistant failed: ${m}`));
    }
  }

  // ---------- App → GPT-Live ----------
  /** Tell Ada something happened (e.g. a visual is ready). respond=true makes her say it. */
  notify(text, respond = false) {
    this.send({ type: respond ? 'session.commentary.append' : 'session.thinking.append', delegation_id: null, content: text.slice(0, 1500) });
  }

  sendAudio(pcm) {
    if (!this.started || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const data = this.inputSampleRate === RATE ? pcm : resamplePcm(pcm, this.inputSampleRate, RATE);
    this.ws.send(JSON.stringify({ type: 'session.input_audio.append', audio: bytesToBase64(data) }));
  }

  send(event) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ event_id: `c${++this.seq}`, ...event }));
  }

  clearTimers() {
    clearTimeout(this.turnTimer); clearTimeout(this.assistantTimer); clearTimeout(this.userTimer);
  }

  close() {
    this.fail(new Error('Connection closed'));
    this.clearTimers();
    this.calls.clear();
    super.close(); // closing the socket makes the relay end the paid session
  }
}

function isSilent(pcm) {
  const v = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  for (let i = 0; i + 1 < pcm.byteLength; i += 2) if (Math.abs(v.getInt16(i, true)) > SILENCE_PEAK) return false;
  return true;
}
