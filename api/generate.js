// POST /api/generate   { kind: "code" | "animation" | "diagram", request, context? }
// The "back-end tool": a stronger text model writes code or a self-contained
// HTML animation while the avatar keeps talking. Uses OpenRouter when
// OPENROUTER_API_KEY is set, otherwise OpenAI.
import { checkAccess } from '../lib/access.js';

const SYSTEM = {
  code: `You write example code for a live lesson. Reply with ONE fenced code block
(\`\`\`language ... \`\`\`) and nothing else. Keep it short, readable, well commented,
and runnable. No more than about 60 lines.`,

  animation: `You make a self-contained HTML explainer animation for a live lesson.
Reply with ONE complete HTML document in a \`\`\`html fenced block and nothing else.
Rules:
- It is shown in an iframe about 720x460 px; make it fill 100% width and height and scale to fit.
- Light theme: white background #ffffff, text #1f2430, accent colours #4f46e5, #10b981, #f59e0b.
- Plain JavaScript, CSS and SVG or <canvas>. Use no external libraries.
- Start playing on load, loop or end on a clear final frame, and include a small Replay button.
- Label things clearly with short captions that explain each step.
- No external images, fonts, alert(), prompt(), forms or network requests.`,

  diagram: `You draw a clear, labelled still diagram or chart for a live lesson.
Reply with ONE complete HTML document in a \`\`\`html fenced block and nothing else.
Rules:
- Shown in an iframe about 720x460 px; fill 100% width and height and scale to fit (use inline SVG with a viewBox).
- Light theme: white background #ffffff, text #1f2430, accent colours #4f46e5, #10b981, #f59e0b.
- A short title at the top, readable labels, no clutter.
- No external images, fonts, scripts from other sites, alert() or network requests.`,
};

SYSTEM.chart = SYSTEM.diagram + ' Use a chart with labelled axes and units. Never invent data.';
SYSTEM.simulation = SYSTEM.animation + ' Make a simulation with labelled controls for changing the parameters.';
for (const kind of ['simulation','animation']) {
  SYSTEM[kind] += ' Use the Web Animations API or CSS animations so the host can pause playback. For multi-step demonstrations put scenes in elements with data-scene attributes in order, one visible at a time. The host handles scene switching. No remote dependencies.';
}

export default async function handler(req, res) {
  if (!checkAccess(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' });
  const { kind, request, context } = req.body || {};
  if (!Object.hasOwn(SYSTEM,kind)) return send(res, 400, { error: 'Unsupported display format' });
  if (!request || typeof request !== 'string') return send(res, 400, { error: 'request is required' });

  const useOpenRouter = !!process.env.OPENROUTER_API_KEY;
  const url = useOpenRouter
    ? 'https://openrouter.ai/api/v1/chat/completions'
    : 'https://api.openai.com/v1/chat/completions';
  const key = useOpenRouter ? process.env.OPENROUTER_API_KEY : process.env.OPENAI_API_KEY;
  const model = useOpenRouter
    ? process.env.OPENROUTER_MODEL || 'google/gemini-2.5-flash'
    : process.env.OPENAI_GENERATOR_MODEL || 'gpt-4.1-mini';
  if (!key) return send(res, 500, { error: 'Server is missing OPENROUTER_API_KEY or OPENAI_API_KEY.' });

  const user = [
    `Make this: ${request.slice(0, 2000)}`,
    context ? `\nWhat the tutor and learner were just saying (for context):\n${String(context).slice(0, 2000)}` : '',
  ].join('');

  const controller = new AbortController();
  res.on('close',()=>controller.abort());
  try {
    const r = await fetch(url, {
      signal:controller.signal,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        ...(useOpenRouter ? { 'X-Title': 'Avatar Tutor' } : {}),
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: SYSTEM[kind] },
          { role: 'user', content: user },
        ],
        temperature: 0.4,
        max_tokens: kind === 'code' ? 1500 : 6000,
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = data.error?.message || data.error || `HTTP ${r.status}`;
      return send(res, 502, { error: `Generator failed: ${msg}` });
    }
    const text = data.choices?.[0]?.message?.content || '';
    const block = extractBlock(text);
    if (!block.body.trim()) return send(res, 502, { error: 'Generator returned nothing usable.' });

    if (kind === 'code') {
      return send(res, 200, { kind, language: block.lang || 'plaintext', code: block.body });
    }
    let html = block.body;
    if (!/<html|<body|<svg|<canvas|<div/i.test(html)) return send(res, 502, { error: 'Generator did not return HTML.' });
    if (!/<html/i.test(html)) html = `<!DOCTYPE html><html><body style="margin:0;background:#ffffff">${html}</body></html>`;
    return send(res, 200, { kind, html, model });
  } catch (err) {
    return send(res, 500, { error: `Generator error: ${err.message}` });
  }
}

function extractBlock(text) {
  const m = text.match(/```([\w+#.-]*)\s*\n([\s\S]*?)```/);
  if (m) return { lang: m[1].toLowerCase(), body: m[2] };
  return { lang: '', body: text };
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}
