# Avatar Tutor

A talking AI tutor. You speak to a photoreal Keyframe Labs avatar ("Ada"), she
answers with OpenAI GPT-Live 1.2 (or the older Realtime API), and while she talks
she puts notes, code and animations on a board next to her.

## Voice engines

Set `OPENAI_VOICE_MODEL` in `.env`:

- **`gpt-live-1.2` (default).** Full duplex: Ada listens while she talks, backchannels and
  stops when interrupted. She doesn't call tools herself: she *delegates* to a backend model
  (`OPENAI_LIVE_BACKEND_MODEL`, default `gpt-6-luna`) that writes on the board. The browser
  reaches GPT-Live through this server's `/api/live` WebSocket relay (`lib/live-relay.js`),
  which keeps your key on the server and ends a lesson after `LIVE_MAX_MINUTES`.
  Costs $0.05 per active minute plus the backend model's tokens.
- **`gpt-realtime-mini` (or another Realtime model).** The voice model calls the board tools itself
  (`src/tutor-agent.js`). Billed by audio tokens. OpenAI retires `gpt-realtime-mini` on Jan 20, 2027.

## How it works

```
Browser mic ──► OpenAI Realtime (gpt-realtime-mini, WebSocket)
                    │  speech audio            │  tool calls
                    ▼                          ▼
        Keyframe avatar (WebRTC video)    Board on the page
                                          • write_on_board → notes (Markdown)
                                          • create_visual  → /api/generate
                                              (OpenRouter or OpenAI writes code,
                                               an animation or a diagram)
                                          • clear_board, set_emotion
```

- `api/session.js` – server: creates the Keyframe session and a 10-minute OpenAI key. Your secret keys never reach the browser.
- `api/generate.js` – server: the "back-end tool" that writes code or a self-contained HTML animation.
- `src/tutor-agent.js` – custom OpenAI Realtime adapter with the teaching tools. (Keyframe's built-in OpenAI adapter only supports the `set_emotion` tool, so this replaces it.)
- `src/app.js` – connects avatar, microphone and agent; draws the board.
- `src/live-agent.js` – GPT-Live adapter: feeds Ada's voice to the avatar and runs the board tools the backend asks for.
- `lib/live-relay.js` – server side of GPT-Live: starts the session (model, voice, prompts, tools) and relays events.
- `lib/tutor-prompt.js` – Ada's personality and teaching rules. Edit this to change how she teaches. GPT-Live uses
  `LIVE_INSTRUCTIONS` (how Ada talks, when to use the board) and `LIVE_BACKEND_INSTRUCTIONS` (how the board is filled).
- `lib/tools.js` – the board tools.
- `src/whiteboard.js` – the whiteboard: draws write / line / rect / ellipse / path / erase operations on a
  1600 × 900 board as animated handwriting.
- `api/whiteboard.js` + `lib/whiteboard-prompt.js` – plans a whiteboard lesson (`OPENAI_BOARD_MODEL`, default
  `gpt-6-luna`) and streams it step by step, so drawing starts within seconds.
- `src/ada-bubble.js` – the round Ada video bubble you can drag anywhere; it remembers where you left it.

The whiteboard protocol comes from [whiteboard-ai-tutor](https://github.com/molly554/whiteboard-ai-tutor) (MIT).

Generated animations run inside a sandboxed iframe (scripts only, no access to the page).

## Run it on your computer

Needs Node.js 18 or newer.

1. `npm install`
2. Copy `.env.example` to `.env` and add `KEYFRAME_API_KEY` and `OPENAI_API_KEY` (and `OPENROUTER_API_KEY` if you want OpenRouter to make the visuals).
3. `npm run dev`
4. Open http://localhost:3000, press **Start lesson**, allow the microphone. Use headphones.

Try: "Teach me how bubble sort works and show me an animation", "Show me Python code for a to-do list", "Draw a diagram of the water cycle".

## Deploy to Vercel

1. Push this folder to GitHub (the `.gitignore` keeps `.env` out).
2. Import the repo in Vercel. It uses `vercel.json` (build → `public`, functions in `api/`).
3. In **Settings → Environment Variables** add the same keys as in `.env`, then redeploy.

Note: Vercel functions can't hold WebSockets, so the GPT-Live relay only runs with `npm run dev`/`npm start`
(or any normal Node host). On Vercel, set `OPENAI_VOICE_MODEL=gpt-realtime-mini`.

## Settings (.env)

| Variable | Default | What it does |
|---|---|---|
| `KEYFRAME_PERSONA` | `public:lyra_persona-1.5-live` | Which avatar. Use a slug (`public:…`) or a persona id. |
| `OPENAI_VOICE_MODEL` | `gpt-live-1.2` | Voice model: `gpt-live-1.2` (GPT-Live) or a Realtime model such as `gpt-realtime-mini`. |
| `OPENAI_LIVE_BACKEND_MODEL` | `gpt-6-luna` | GPT-Live only: model that decides what goes on the board. |
| `OPENAI_SPEECH_EAGERNESS` | `medium` | GPT-Live only: `low` gives you more time to finish speaking, `high` replies sooner. |
| `LIVE_MAX_MINUTES` | `10` | GPT-Live only: a lesson is ended after this many minutes. |
| `OPENAI_VOICE` | `marin` | OpenAI voice. |
| `OPENROUTER_MODEL` | `google/gemini-2.5-flash` | Model that writes code/animations when `OPENROUTER_API_KEY` is set. |
| `OPENAI_GENERATOR_MODEL` | `gpt-4.1-mini` | Same, when only an OpenAI key is set. |

## Keyframe free plan limits

30 minutes a month, 5 minutes per conversation, 1 session at a time. If starting
fails with "Keyframe said 403 … plan … does not support model", your plan doesn't
include that avatar model: try another persona in `KEYFRAME_PERSONA` or move to Starter.
