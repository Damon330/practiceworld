# Handoff: Avatar Tutor — redesign the UI and build Phases 2 and 3

You are taking over an existing, working web app. Read this whole brief, then `docs/USER-FLOW.md`,
`README.md` and the code before changing anything. Ask the user when something here is unclear or
when a choice would change cost, the user flow, or how the app feels. The user is not a developer:
explain things in plain language and keep technical detail for when they ask.

## 1. What the product is
A learner uploads their own course (PDF, Word, text or PowerPoint). An AI breaks it into lessons.
**Ada**, a photoreal talking video tutor, teaches each lesson out loud while she writes and draws
on a **whiteboard**, step by step. The learner can interrupt by voice or text at any time.

## 2. Your job
1. **Redesign the whole UI** (the user did not like the current one; see section 5).
2. **Phase 2:** home screen with courses, upload, AI lesson planning, editable course plan, saved progress.
3. **Phase 3:** interruptions answered on the whiteboard, end-of-lesson check question, lesson complete
   screen, session-limit handling, polish.

Work in phases and check in with the user after each one (they test, then you continue). Suggested order:
redesign the existing classroom + add the new screens' shells → Phase 2 → Phase 3.

## 3. Decisions the user already made (do not change without asking)
- **No login.** Courses, plans and progress live in the browser only (use IndexedDB for course text;
  localStorage is too small for big files). An optional server **access code** protects credits.
- **Uploads:** PDF, .docx, .txt, .md, .pptx. No video. Extract text in the browser.
- **Whiteboard is the main teaching surface.** Notes, copyable code and AI-made animations/diagrams
  go in a secondary side panel.
- **Ada leads** each lesson step by step; learner can interrupt; each lesson ends with a short check question.
- **Ada is a round video bubble the learner can drag anywhere on screen**, and it remembers where it was
  left (like Keyframe's own round avatar). Keep this.
- **Each step is planned first** (what to draw + what to say). Ada says each step in her **own words**
  (not word-for-word) while it is drawn; the next step waits for her.
- **After upload the learner sees an editable lesson plan**: rename, reorder, delete, add lessons; progress ticks.
- **Whiteboard and planning model:** OpenAI `gpt-6-luna` (user's choice; uses their OpenAI key).
- **Voice model:** `gpt-live-1.2`. Never switch the voice to a more expensive model without asking.
- **Skip** the whiteboard repo's interactive "widgets" for now.
- The user originally asked for a light, clean look. If the attached design suggests otherwise, ask them.

## 4. The design reference (attached by the user)
The user has attached a sample UI document. **Use it as inspiration, not as a spec.** Take its mood,
layout ideas, typography, colour and component style as a starting point, then be more creative than it:
make the app feel premium, calm and delightful to learn in. Things that matter most to the user:
- The **classroom** must feel focused: big whiteboard, Ada's round bubble floating on top, minimal chrome.
- Clear, friendly **empty, loading and error states** everywhere (planning a course can take 10–30 s,
  connecting can take up to 30 s on slow internet).
- Works well on **desktop and phone** (the whiteboard is 16:9, so think about phone portrait).
- Motion that helps (Ada's speaking ring, steps appearing), respects reduced-motion settings.
Before building, show the user a short description or quick mockup of your design direction and get a yes.

## 5. Current state of the code
- Repo: `C:\Users\mccha\Downloads\avatar-tutor`, Git branch `main`, GitHub `samuelbusayo/avatar-tutor` (private).
- **Latest commit `57f5ec8` (Phase 1) is NOT pushed yet.** Pushing to `main` auto-deploys to
  Render (https://avatar-tutor-pe15.onrender.com), so only push when the user says so.
- `docs/USER-FLOW.md` describes every screen and state. It ends with a table of the **element ids the
  classroom code depends on**: you may change all markup and CSS, but keep those ids or update `src/app.js`.
- No framework. Node 20+, plain ES modules, esbuild. `npm run build` bundles `src/` into `public/`.
  `npm run dev` = build + start on http://localhost:3000. You may add a UI library or framework if it
  clearly helps, but tell the user why first; keep the build simple and Render-compatible.

### Architecture
```
Browser ──WebSocket──► server.js /api/live (relay, keeps OpenAI key on server) ──► OpenAI GPT-Live (voice)
   │                                                     GPT-Live delegates board work to a backend model
   │                                                     (gpt-6-luna) that calls our tools; tools run in the browser
   ├─ WebRTC ──► Keyframe (Ada's lip-synced video; the browser feeds it GPT-Live's raw audio)
   ├─ POST /api/session   → creates a Keyframe session (+ OpenAI token only for the older Realtime mode)
   ├─ POST /api/whiteboard → gpt-6-luna plans a lesson, streamed as NDJSON, one step per line
   └─ POST /api/generate  → code / HTML animation / diagram for the side panel
```

### Files
| File | What it does |
|---|---|
| `server.js` | Local/Render HTTP server: serves `public/`, routes `/api/*`, attaches the GPT-Live relay. Reads `.env`. |
| `api/session.js` | Starts a Keyframe avatar session. **Each call creates a real session (uses Keyframe minutes).** |
| `api/whiteboard.js` | Streams a whiteboard lesson (`mode: "continue"` + `board` state also supported, for interruptions). Repairs ops missing their `op` field. |
| `api/generate.js` | Code/animation/diagram generator for the side panel (OpenRouter if key set, else OpenAI). |
| `lib/live-relay.js` | GPT-Live WebSocket relay: session config, prompts, tools, 10-minute cap, origin + access-code checks. |
| `lib/tutor-prompt.js` | Ada's prompts: `LIVE_INSTRUCTIONS` (voice), `LIVE_BACKEND_INSTRUCTIONS` (board model), greeting; also the older Realtime prompt. |
| `lib/whiteboard-prompt.js` | Whiteboard lesson-writer prompt (board 1600×900, ops, layout rules, JSON Lines). |
| `lib/tools.js` | Tools: `teach_on_whiteboard`, `write_on_board`, `create_visual`, `clear_board`, `set_emotion`. |
| `lib/access.js` | Optional `ACCESS_CODE` check (header `X-Access-Code`; `?code=` for the relay). |
| `lib/voice-config.js` | Voice settings from env (`OPENAI_VOICE_MODEL`, backend model, speech eagerness, max minutes). |
| `src/app.js` | Classroom logic: session start/stop, tool handling, step-by-step lesson playback synced to Ada, side panel. `window.tutorBoard` exposes helpers for testing without a live session. |
| `src/live-agent.js` | GPT-Live agent: feeds audio to the avatar, detects turns from audio, runs backend tool calls. |
| `src/tutor-agent.js` | Older OpenAI Realtime agent (used if `OPENAI_VOICE_MODEL` is a Realtime model). |
| `src/whiteboard.js` | Whiteboard renderer: write/line/rect/ellipse/path/erase as animated handwriting (Caveat font), overlap nudging, `getState()` for interruptions. |
| `src/ada-bubble.js` | Draggable round Ada bubble (mouse, touch, arrow keys), position saved in localStorage. |

The whiteboard protocol is adapted from https://github.com/molly554/whiteboard-ai-tutor (MIT); keep the credit.

## 6. What to build

### Phase 2 — courses
- **Home:** course cards (title, lessons, progress, last opened, Continue; rename/delete), Upload, and
  "Quick lesson" (any topic, no course).
- **Upload + text extraction in the browser:** PDF (`pdfjs-dist`), .docx (`mammoth`), .pptx (unzip
  with `jszip`, read slide XML text), .txt/.md as is. Handle: unsupported type, too large, **no text found**
  (scanned PDF — say so; OCR is out of scope unless the user asks).
- **New server route for planning**, e.g. `POST /api/plan`: course text → JSON course plan
  (title, summary, lessons with title, goal, minutes, and which part of the text each lesson covers).
  Use `gpt-6-luna` via the Responses API (see `api/whiteboard.js` for the pattern). Long courses: chunk
  or summarise so the request stays a sensible size and cost. Every new route must call `checkAccess`.
- **Course plan screen:** edit title, rename/reorder (drag)/delete/add lessons, regenerate, start/continue.
- **Store** courses, plans, source text and progress in IndexedDB.
- **Teaching a course lesson:** pass the lesson's source text as `context` to `teachOnWhiteboard()`
  (it already accepts `{ context }`) and tell Ada which lesson she is teaching (e.g. via `agent.notify`).

### Phase 3 — teaching quality
- **Interruptions on the board:** when the learner asks something mid-lesson, pause the step queue, call
  `/api/whiteboard` with `mode: "continue"`, the question and `whiteboard.getState()`, play those steps,
  then resume the lesson.
- **Check question** at the end (the last step already asks one in `say`): capture the answer, let Ada
  give feedback, record the result.
- **Lesson complete** screen; mark progress; Next lesson / Back to plan.
- **Session limits:** free Keyframe plan = 5 min per conversation, 1 at a time, 30 min/month; the relay
  stops lessons after 10 min. Show a friendly "session ended — continue lesson" state that resumes from
  the current step.
- Also decide with the user: Pause button? Several files per course? "Review board" design? A nicer
  access-code prompt than the browser `prompt()`?

## 7. Rules
- **Never print, log, commit or paste API keys.** Keys live in `.env` (git-ignored) and in Render's
  environment settings. Never ask the user to paste keys in chat.
- **Spend as little as possible while testing.** Test UI with `window.tutorBoard` and recorded/mock data.
  Run the server with blank keys (`KEYFRAME_API_KEY= OPENAI_API_KEY= node server.js`) when you only need
  the UI. Calling `/api/session` with real keys starts a paid Keyframe session — don't do it by accident.
  Real AI calls (planning, whiteboard) cost fractions of a cent; fine in moderation.
- Only the user can test the full live lesson (mic, voice, avatar). Tell them exactly what to try.
- Commit in small steps with clear messages ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Don't push without the user's OK.
- Keep `npm run build` working and the Render start command `npm start`.
- Vercel is not supported (the voice relay needs WebSockets); don't move hosting without asking.

## 8. Known issues and risks
- **Ada speaking in sync with the whiteboard has not been tested live yet.** Step timing waits for Ada's
  turn to start and end (`waitForAda` in `src/app.js`), with time limits; it may need tuning.
- GPT-Live gives no "finished speaking" event; `src/live-agent.js` ends a turn after ~650 ms of silent audio.
- `gpt-6-luna` draws simpler diagrams than top models; prompts were tuned once. Check real lessons visually.
- The user's internet to OpenAI has been slow at times (15–35 s to start a session); show patient loading states.
- Side-panel generator defaults: `gpt-4.1-mini` (OpenAI retires it on Jan 14, 2027) and OpenRouter
  `google/gemini-2.5-flash` (no longer listed on OpenRouter). Suggest moving to `gpt-6-luna`; ask first.
- One accidental real Keyframe session was created during earlier testing; avoid repeating that.

## 9. First steps
1. Read `docs/USER-FLOW.md`, `README.md`, `src/app.js`, `src/whiteboard.js`, `lib/live-relay.js`.
2. `npm install`, `npm run build`, run with blank keys, open http://localhost:3000 and try
   `window.tutorBoard.whiteboard.playOps([...])` in the console to see the whiteboard.
3. Study the attached design reference, propose your design direction to the user, get a yes.
4. Build in phases, checking in after each.
