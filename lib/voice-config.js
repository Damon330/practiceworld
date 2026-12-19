// Which OpenAI voice model to use, read from .env. Shared by /api/session and the GPT-Live relay.
export function voiceConfig(env = process.env) {
  const model = env.OPENAI_VOICE_MODEL || env.OPENAI_REALTIME_MODEL || 'gpt-live-1.2';
  return {
    model,
    voice: env.OPENAI_VOICE || 'marin',
    // gpt-live-* models use the GPT-Live API; everything else uses the Realtime API.
    live: /^gpt-live/i.test(model),
    backendModel: env.OPENAI_LIVE_BACKEND_MODEL || 'gpt-6-luna',
    speechEagerness: env.OPENAI_SPEECH_EAGERNESS || undefined, // low | medium | high
    maxMinutes: Number(env.LIVE_MAX_MINUTES) || 10,
  };
}
