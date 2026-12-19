// A custom OpenAI Realtime agent for the Keyframe avatar.
//
// Why custom: Keyframe's built-in OpenAI adapter only knows one tool
// (set_emotion) and rejects every other tool call. This adapter follows the
// same event contract (Keyframe's BaseAgent) but declares the teaching tools
// and hands every tool call to your app.
import { BaseAgent, EMOTIONS, resamplePcm, base64ToBytes, bytesToBase64 } from '@keyframelabs/elements';
import { TOOLS } from '../lib/tools.js';

const OPENAI_WS = 'wss://api.openai.com/v1/realtime';
const RATE = 24000; // OpenAI and the avatar both use 24 kHz 16-bit mono PCM

export { TOOLS };

export class TutorAgent extends BaseAgent {
  agentName = 'TutorAgent';

  /** @param {(name: string, args: object) => object} onToolCall returns the result sent back to the model */
  constructor(onToolCall) {
    super();
    this.onToolCall = onToolCall;
    this.hasAudio = false;          // the current avatar turn has received audio
    this.transcript = '';
    this.droppedResponseId = null;  // response cut off by the learner
    this.currentResponseId = null;
    this.handledCalls = new Set();
    this.userSpeaking = false;
    this.responseActive = false;    // OpenAI allows only one reply at a time
    this.responseQueued = false;    // ask for another reply once this one ends
  }

  /** config: { token, model, voice, inputSampleRate } */
  connect(config) {
    if (this.ws) throw new Error('Already connected');
    this.inputSampleRate = config.inputSampleRate || 16000;
    this.voice = config.voice || 'marin';
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
      this.timer = setTimeout(() => this.fail(new Error('Timed out connecting to OpenAI Realtime')), 12000);
      this.ws = new WebSocket(`${OPENAI_WS}?model=${encodeURIComponent(config.model)}`, [
        'realtime',
        `openai-insecure-api-key.${config.token}`,
      ]);
      this.ws.onerror = () => this.fail(new Error('Could not connect to OpenAI Realtime'));
      this.ws.onclose = (e) => {
        this.fail(new Error(`OpenAI closed the connection (${e.code}${e.reason ? ': ' + e.reason : ''})`));
        this.ws = null;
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
      case 'session.created':
        this.send({
          type: 'session.update',
          session: {
            type: 'realtime',
            output_modalities: ['audio'],
            audio: {
              input: {
                format: { type: 'audio/pcm', rate: RATE },
                transcription: { model: 'gpt-4o-mini-transcribe' },
                turn_detection: { type: 'semantic_vad' },
              },
              output: { format: { type: 'audio/pcm', rate: RATE }, voice: this.voice },
            },
            tools: TOOLS,
            tool_choice: 'auto',
          },
        });
        break;

      case 'session.updated':
        if (this.pending) {
          clearTimeout(this.timer);
          const p = this.pending; this.pending = null;
          this.setState('listening');
          p.resolve();
          // Say hello first, so the learner knows the tutor is live.
          this.requestResponse();
        }
        break;

      case 'response.created':
        this.responseActive = true;
        this.currentResponseId = msg.response?.id;
        break;

      case 'response.output_audio.delta':
        if (!msg.delta || msg.response_id === this.droppedResponseId) return;
        if (!this.hasAudio) {
          this.hasAudio = true;
          this.events.emit('turnStart', undefined);
          this.setState('speaking');
        }
        this.emitAudio(base64ToBytes(msg.delta));
        break;

      case 'response.output_audio_transcript.delta':
        if (!msg.delta || msg.response_id === this.droppedResponseId) return;
        this.transcript += msg.delta;
        this.events.emit('transcriptDelta', { role: 'assistant', delta: msg.delta, fullText: this.transcript });
        break;

      case 'response.output_audio_transcript.done':
        if (msg.transcript) this.events.emit('transcript', { role: 'assistant', text: msg.transcript });
        this.transcript = '';
        break;

      case 'conversation.item.input_audio_transcription.completed':
        if (msg.transcript?.trim()) this.events.emit('transcript', { role: 'user', text: msg.transcript.trim() });
        break;

      case 'input_audio_buffer.speech_started':
        // The learner barged in: stop the avatar and drop the rest of that reply.
        // OpenAI cancels it and answers the learner itself, so nothing is queued.
        this.userSpeaking = true;
        this.responseQueued = false;
        this.cutOff();
        break;

      case 'input_audio_buffer.speech_stopped':
        this.userSpeaking = false;
        break;

      case 'response.done':
        this.responseActive = false;
        this.currentResponseId = null;
        this.onResponseDone(msg.response);
        break;

      case 'error': {
        const message = msg.error?.message || 'Unknown OpenAI Realtime error';
        // A cancel that raced with the end of a reply is harmless.
        if (/no active response|Cancellation failed/i.test(message)) return;
        // Our request raced with a reply OpenAI started itself: ask again after it.
        if (msg.error?.code === 'conversation_already_has_active_response' || /already has an active response/i.test(message)) {
          this.responseActive = true;
          this.responseQueued = true;
          return;
        }
        // The reply we asked for was refused, so it will never start.
        if (!this.currentResponseId) this.responseActive = false;
        console.error('[TutorAgent]', msg.error);
        if (this.pending) this.fail(new Error(message));
        else this.events.emit('error', new Error(message));
        break;
      }
    }
  }

  onResponseDone(response) {
    const calls = (response?.output || []).filter((o) => o.type === 'function_call' && !this.handledCalls.has(o.call_id));
    if (response?.status === 'cancelled') { this.endTurn(); this.flushQueued(); return; }
    if (response?.status === 'failed') {
      const e = response.status_details?.error;
      this.events.emit('error', new Error(`OpenAI could not reply: ${e?.message || e?.code || 'unknown error'}`));
      this.responseQueued = false;
      this.endTurn();
      return;
    }

    let needsReply = false;
    for (const call of calls) {
      this.handledCalls.add(call.call_id);
      let args = {};
      try { args = call.arguments ? JSON.parse(call.arguments) : {}; } catch { /* keep {} */ }
      let result;
      if (call.name === 'set_emotion') {
        const e = String(args.emotion || '').toLowerCase();
        if (EMOTIONS.includes(e)) { this.events.emit('emotion', e); result = { ok: true }; }
        else result = { error: 'Unknown emotion' };
      } else {
        needsReply = true;
        try { result = this.onToolCall(call.name, args) ?? { ok: true }; }
        catch (err) { result = { error: err.message }; }
      }
      this.send({
        type: 'conversation.item.create',
        item: { type: 'function_call_output', call_id: call.call_id, output: JSON.stringify(result) },
      });
    }
    // set_emotion alone: only ask for a reply if the model hasn't spoken yet.
    if (calls.length && !needsReply && !this.hasAudio) needsReply = true;

    if (needsReply) { // keep the avatar turn open
      this.responseQueued = false;
      this.requestResponse();
    } else {
      this.endTurn();
      this.flushQueued();
    }
  }

  /** Ask for a reply now, or as soon as the current one is finished. */
  requestResponse() {
    if (this.responseActive) { this.responseQueued = true; return; }
    this.responseActive = true;
    this.send({ type: 'response.create' });
  }

  flushQueued() {
    if (!this.responseQueued || this.userSpeaking) return;
    this.responseQueued = false;
    this.requestResponse();
  }

  /** Stop the avatar and ignore the rest of the current reply. */
  cutOff() {
    this.droppedResponseId = this.currentResponseId;
    this.hasAudio = false;
    this.transcript = '';
    this.events.emit('interrupted', undefined);
    this.setState('listening');
  }

  endTurn() {
    if (this.hasAudio) {
      this.events.emit('audioEnd', undefined);
      this.events.emit('turnEnd', undefined);
    }
    this.hasAudio = false;
    this.transcript = '';
    this.setState('listening');
  }

  /** Tell the tutor something happened (e.g. a visual is ready). respond=true makes it comment. */
  notify(text, respond = false) {
    this.send({
      type: 'conversation.item.create',
      item: { type: 'message', role: 'system', content: [{ type: 'input_text', text }] },
    });
    if (respond && this.state === 'listening' && !this.userSpeaking) this.requestResponse();
  }

  /** Learner typed instead of speaking. Like barge-in, it cuts off the current reply. */
  sendText(text) {
    if (this.responseActive) this.send({ type: 'response.cancel' });
    this.cutOff();
    this.send({
      type: 'conversation.item.create',
      item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] },
    });
    this.requestResponse();
  }

  sendAudio(pcm) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const data = this.inputSampleRate === RATE ? pcm : resamplePcm(pcm, this.inputSampleRate, RATE);
    this.ws.send(JSON.stringify({ type: 'input_audio_buffer.append', audio: bytesToBase64(data) }));
  }

  send(event) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(event));
  }

  close() {
    this.fail(new Error('Connection closed'));
    this.handledCalls.clear();
    super.close();
  }
}
