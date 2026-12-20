// POST /api/session
// Creates one Keyframe avatar session and one short-lived OpenAI Realtime key.
// Your secret keys stay here on the server; the browser only gets the
// per-session details.
import { checkAccess } from '../lib/access.js';
import { TUTOR_INSTRUCTIONS } from '../lib/tutor-prompt.js';
import { voiceConfig } from '../lib/voice-config.js';

const KEYFRAME_API = 'https://api.keyframelabs.com/v1/sessions';
const OPENAI_SECRETS = 'https://api.openai.com/v1/realtime/client_secrets';

export default async function handler(req, res) {
  if (!checkAccess(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });

  const kflKey = process.env.KEYFRAME_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  const missing = [!kflKey && 'KEYFRAME_API_KEY', !openaiKey && 'OPENAI_API_KEY'].filter(Boolean);
  if (missing.length) {
    return send(res, 500, { error: `Server is missing ${missing.join(' and ')}. Check the server configuration.` });
  }

  const persona = process.env.KEYFRAME_PERSONA || 'public:lyra_persona-1.5-live';
  const { model, voice, live, maxMinutes } = voiceConfig();

  const personaBody = persona.startsWith('public:') || persona.startsWith('org:')
    ? { persona_slug: persona }
    : { persona_id: persona };

  try {
    // Run both requests at the same time to keep start-up fast.
    const [kfl, oai] = await Promise.all([
      fetch(KEYFRAME_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${kflKey}` },
        body: JSON.stringify(personaBody),
      }),
      // GPT-Live: the browser talks to OpenAI through this server's /api/live relay,
      // which starts the session itself, so no browser token is needed.
      live ? null : fetch(OPENAI_SECRETS, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey}` },
        body: JSON.stringify({
          expires_after: { anchor: 'created_at', seconds: 600 },
          session: { type: 'realtime', model, instructions: TUTOR_INSTRUCTIONS },
        }),
      }),
    ]);

    if (!kfl.ok) {
      const detail = await readError(kfl);
      const hint = kfl.status === 403
        ? ' Your Keyframe plan may not include this avatar model. Try another persona in KEYFRAME_PERSONA, or upgrade the plan.'
        : kfl.status === 503 ? ' Keyframe has no free capacity right now; try again in a minute.' : '';
      return send(res, 502, { error: `Keyframe said ${kfl.status}: ${detail}.${hint}` });
    }
    if (oai && !oai.ok) {
      return send(res, 502, { error: `OpenAI said ${oai.status}: ${await readError(oai)}` });
    }

    const avatar = await kfl.json();
    const secret = oai ? await oai.json() : null;
    return send(res, 200, {
      maxMinutes,
      sessionDetails: {
        server_url: avatar.server_url,
        participant_token: avatar.participant_token,
        agent_identity: avatar.agent_identity,
      },
      openai: live ? { mode: 'live', model, voice } : { mode: 'realtime', token: secret.value, model, voice },
    });
  } catch (err) {
    return send(res, 500, { error: `Could not start the session: ${err.message}` });
  }
}

async function readError(r) {
  const text = await r.text();
  try {
    const j = JSON.parse(text);
    return j.detail || j.error?.message || j.error || text;
  } catch {
    return text.slice(0, 300);
  }
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}
