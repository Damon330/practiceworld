// GPT-Live relay: the browser connects to ws://<this server>/api/live, and this
// server opens the GPT-Live WebSocket with your OpenAI key (which never reaches
// the browser), starts the session, and passes events both ways.
//
// Why a relay: GPT-Live's browser path is WebRTC, which plays the voice itself.
// The Keyframe avatar needs the raw audio to lip-sync, and GPT-Live only sends
// raw audio over a WebSocket authenticated with the secret key.
import { WebSocket, WebSocketServer } from 'ws';
import { COURSE_TOOLS } from './classroom.js';
import { COURSE_INSTRUCTIONS, COURSE_BACKEND_INSTRUCTIONS, LIVE_INSTRUCTIONS, LIVE_BACKEND_INSTRUCTIONS, LIVE_GREETING } from './tutor-prompt.js';
import { TOOLS } from './tools.js';
import { voiceConfig } from './voice-config.js';
import { accessAllowed } from './access.js';

const LIVE_URL = process.env.OPENAI_LIVE_URL || 'wss://api.openai.com/v1/live/sessions';

// The only events the browser may send. Session settings stay on the server.
const ALLOWED_FROM_BROWSER = new Set([
  'session.input_audio.append', 'session.input_audio.mute', 'session.input_audio.unmute',
  'session.thinking.append', 'session.commentary.append',
  'response.item.create', 'response.create',
]);

export function sessionStart(cfg, course = false) {
  return {
    type: 'session.start',
    event_id: 'start',
    session: {
      model: cfg.model,
      instructions: course ? COURSE_INSTRUCTIONS : LIVE_INSTRUCTIONS,
      input: [{ type: 'message', role: 'developer', content: [{ type: 'input_text', text: course ? "Welcome the learner briefly. Their lesson is already selected. Wait for Board step messages." : LIVE_GREETING }] }],
      audio: { format: { type: 'audio/pcm', rate: 24000 }, output: { voice: cfg.voice } },
      ...(cfg.speechEagerness ? { speech_eagerness: cfg.speechEagerness } : {}),
      delegation: {
        type: 'responses',
        responses: {
          model: cfg.backendModel,
          instructions: course ? COURSE_BACKEND_INSTRUCTIONS : LIVE_BACKEND_INSTRUCTIONS,
          tools: course ? TOOLS.filter(tool=>COURSE_TOOLS.has(tool.name)) : TOOLS,
          tool_choice: 'auto',
          parallel_tool_calls: true,
          reasoning: { effort: 'low' },
        },
      },
    },
  };
}

// Orca forwards the browser's original Origin but rewrites Host to the local Node server.
// Trust only this project's preview on a loopback connection to a loopback host.
export function acceptsOrigin(origin, host, address) {
  if (!origin || !host) return false;
  let page, target;
  try {
    page = new URL(origin);
    target = new URL('http://' + host);
  } catch { return false; }
  if (!['http:', 'https:'].includes(page.protocol) || origin !== page.origin) return false;
  if (page.host === host) return true;
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address)
    && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
    && page.hostname === 'avatar-tutor.orca.localhost' && !!page.port;
}

export function attachLiveRelay(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    const check = url.pathname === '/api/live/check';
    if (!check && url.pathname !== '/api/live') return socket.destroy();
    // Only this app's own page may start a session (other websites could otherwise
    // open ws://localhost:3000 in your browser and spend your credits).
    const origin = req.headers.origin;
    if (!acceptsOrigin(origin, req.headers.host, socket.remoteAddress)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      return socket.destroy();
    }
    if (!accessAllowed(url.searchParams.get('code'))) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      return socket.destroy();
    }
    wss.handleUpgrade(req, socket, head, (browser) => {
      if (check) {
        browser.send('ready');
        browser.close(1000);
        return;
      }
      relay(browser, url.searchParams.get('course') === '1');
    });
  });
}

function relay(browser, course) {
  const cfg = voiceConfig();
  const key = process.env.OPENAI_API_KEY;
  const toBrowser = (event) => { if (browser.readyState === WebSocket.OPEN) browser.send(JSON.stringify(event)); };
  const fail = (message) => { toBrowser({ type: 'error', error: { code: 'relay_error', message } }); browser.close(1011, 'relay error'); };

  if (!key) return fail('Server is missing OPENAI_API_KEY. Add it to .env.');
  if (!cfg.live) return fail(`OPENAI_VOICE_MODEL is ${cfg.model}, which is not a GPT-Live model.`);

  const started = Date.now();
  let seconds = 0, closing = false, closeTimer = null, confirmed = false;
  const upstream = new WebSocket(LIVE_URL, { headers: { Authorization: `Bearer ${key}` } });

  // Hard stop so a forgotten tab can't keep a paid session open.
  const limit = setTimeout(() => {
    toBrowser({ type: 'error', error: { code: 'time_limit', message: `The lesson reached the ${cfg.maxMinutes}-minute limit (LIVE_MAX_MINUTES).` } });
    finish();
  }, cfg.maxMinutes * 60_000);

  function finish() {
    if (closing) return;
    closing = true;
    clearTimeout(limit);
    if (upstream.readyState === WebSocket.OPEN) {
      upstream.send(JSON.stringify({ type: 'session.close' }));
      closeTimer = setTimeout(() => upstream.terminate(), 10_000); // wait for session.closed
    } else {
      upstream.terminate();
    }
  }

  upstream.on('open', () => {
    console.log(`[live] session starting: ${cfg.model}, voice ${cfg.voice}, board model ${cfg.backendModel}`);
    upstream.send(JSON.stringify(sessionStart(cfg, course)));
  });

  upstream.on('message', (data, isBinary) => {
    if (isBinary) return;
    const text = data.toString();
    let event;
    try { event = JSON.parse(text); } catch { return; }
    if (event.type === 'session.usage.updated') seconds = event.usage?.seconds ?? seconds;
    if (event.type === 'error') console.warn('[live] error:', event.error?.code, event.error?.message);
    if (event.type === 'session.closed') {
      seconds = event.usage?.seconds ?? seconds;
      confirmed = true;
      console.log(`[live] session closed (${event.reason}): ${seconds}s of voice billed`);
      clearTimeout(closeTimer);
      upstream.close();
    }
    if (browser.readyState === WebSocket.OPEN) browser.send(text);
  });

  upstream.on('unexpected-response', (req, res) => {
    let body = '';
    res.on('data', (c) => (body += c));
    res.on('end', () => {
      let message = body.slice(0, 300);
      try { const j = JSON.parse(body); message = j.error?.message || message; } catch {}
      console.warn(`[live] OpenAI refused the connection: ${res.statusCode} ${message}`);
      fail(`OpenAI said ${res.statusCode}: ${message}`);
    });
  });

  upstream.on('error', (err) => { if (!closing) fail(`Could not reach GPT-Live: ${err.message}`); });

  upstream.on('close', (code) => {
    clearTimeout(limit);
    clearTimeout(closeTimer);
    const after = Math.round((Date.now() - started) / 1000);
    if (!closing) console.log(`[live] OpenAI closed the session (${code}) after ${after}s`);
    else if (!confirmed) console.log(`[live] session ended after ${after}s (connection closed; OpenAI didn't confirm the final usage)`);
    closing = true;
    if (browser.readyState === WebSocket.OPEN) browser.close(1000, 'session ended');
  });

  browser.on('message', (data, isBinary) => {
    if (isBinary || closing) return;
    let event;
    try { event = JSON.parse(data.toString()); } catch { return; }
    if (!ALLOWED_FROM_BROWSER.has(event?.type)) return;
    if (upstream.readyState === WebSocket.OPEN) upstream.send(JSON.stringify(event));
  });

  browser.on('close', finish);
  browser.on('error', finish);
}
