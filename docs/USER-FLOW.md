# Avatar Tutor — User flow (for the UI redesign)

Status: Phase 1 (classroom with whiteboard + Ada) is built; Phases 2–3 below are agreed but not built yet.

## Product in one line
A learner uploads their own course; AI splits it into lessons; Ada, a photoreal talking video tutor,
teaches each lesson out loud while writing and drawing on a whiteboard. The learner can interrupt
by voice or text at any time.

## Fixed decisions (from the product owner)
- **No login.** Courses, lesson plans and progress are saved in the browser only (lost if browser data is cleared).
  An optional **access code** (set by the owner on the server) is asked once per tab before anything costs money.
- **Uploads:** PDF, Word (.docx), text (.txt, .md), PowerPoint (.pptx). No video.
- **Whiteboard is the main teaching surface.** Notes, copyable code and AI-made animations/diagrams live in a
  secondary side panel.
- **Ada leads** each lesson step by step; the learner can interrupt; each lesson ends with a short check question.
- **Ada is a round video bubble** that can be dragged anywhere on screen and remembers its position.
- **Light, clean look** (classroom whiteboard feel).
- **After upload, the learner sees and can edit the lesson plan** (rename, reorder, delete, add), and progress is tracked.

---

## Screens and flow

### 1. Home — "My courses"
- **First visit (empty):** short explanation + big "Upload a course" action + "Quick lesson" (learn any topic without a course).
- **Returning:** grid/list of course cards: title, number of lessons, progress (e.g. 3 / 8 done), last opened,
  "Continue" button. Card menu: rename, delete course.
- **Quick lesson:** opens the Classroom (screen 4) with no course; the learner names any topic to Ada.

### 2. Upload
1. Learner drags a file in or browses (PDF / DOCX / TXT / MD / PPTX). One file per course (multi-file: open question).
2. States to design:
   - Reading the file (text extraction happens in the browser).
   - "AI is planning your lessons…" (takes ~10–30 s).
   - Errors: unsupported type; file too large; **no text found** (scanned PDF / images only); AI planning failed (retry).
3. On success → Course plan (screen 3).

### 3. Course plan (editable)
- Course title (editable) + short AI summary of the course.
- Ordered list of lessons. Each lesson: title, 1-line goal, estimated minutes, status
  (not started / in progress / done ✓).
- Actions: rename lesson, reorder (drag), delete, add a lesson (title + optional goal), regenerate plan.
- Primary action: "Start course" (first time) or "Continue: Lesson N" (returning). Each lesson also has its own "Start".

### 4. Classroom (lesson) — built in Phase 1, to be redesigned
Layout elements:
- **Whiteboard** (main, 16:9, drawn in handwriting; title + step-by-step drawings).
- **Ada bubble** (round video, draggable, speaking ring, name tag, live dot).
- **Step progress** (Step 3 of 6 + step title + progress bar/dots).
- **Captions** (what Ada is saying; what the learner said).
- **Input dock:** mic mute/unmute, text box ("Ask Ada…"), send.
- **Top bar:** course / lesson title, connection status, session timer, Notes button (badge with new items), Start / End.
- **Side panel "Notes & visuals":** note cards (Markdown), code cards (Copy), animation/diagram cards
  (Replay, Full screen). Opens automatically on desktop when something is added; badge on mobile.
- **Wipe board** button on the whiteboard.

Flow:
1. Learner presses **Start lesson** → (access code prompt, once per tab, if the owner set one) → browser asks for
   **microphone permission** → "Connecting…" (can take 5–30 s on slow internet).
2. Ada's video appears in the bubble; she **greets** the learner.
3. In a course: Ada introduces the lesson. In Quick lesson: learner names a topic (voice, text, or topic chips).
4. **Teaching loop:** a step is drawn on the whiteboard while Ada explains it in her own words; the next step
   waits until she finishes. Board shows "Ada is planning the lesson…" / "Preparing the next step…" while waiting.
5. **Interruption** (any time, voice or text): Ada stops, answers (Phase 3: she also draws the answer on the board),
   then the lesson continues.
6. **Check question** at the end of the lesson: Ada asks; learner answers by voice/text; Ada gives feedback.
7. Lesson marked **done** → "Next lesson" / "Back to course plan".
8. **End** button any time → session closes (stops costs). Progress so far is kept.

Session limits the UI must handle gracefully:
- Lessons are auto-ended after 10 minutes (owner setting) and the free avatar plan allows 5 minutes per
  conversation and only 1 conversation at a time → need a friendly "Session ended — continue lesson" state.
- Connection lost / OpenAI or avatar error → error message + retry.
- Microphone blocked → instructions to allow it.

### 5. Lesson complete
- Summary of what was covered (step titles), check-question result, buttons: Next lesson, Review board, Back to plan.

---

## States to design everywhere
Empty, loading, error, offline/slow connection, mobile portrait (whiteboard is 16:9, so small), mobile landscape,
keyboard-only use (Ada bubble moves with arrow keys), reduced motion.

## Open questions for the redesign
- Should there be a **Pause** button for the lesson?
- One file per course, or several files merged into one course?
- What does "Review board" look like — replay steps, or static snapshots per step?
- Where does the **access code** prompt live (it is currently a browser prompt box)?

---

## Technical hooks (for whoever implements the new design)
The classroom logic (`src/app.js`) finds elements by these ids. A new design can change all markup and CSS,
but must keep these ids (or tell the developer the new ones):

| id | what it is |
|---|---|
| `app` | root; `data-panel="open|closed"` toggles the side panel |
| `ada` | Ada bubble; `data-live`, `data-speaking` set by code; dragged by `src/ada-bubble.js` |
| `avatar-video`, `avatar-audio` | Ada's video and audio elements (video must stay inside `#ada`) |
| `start-btn`, `stop-btn`, `mic-btn` | start, end, mute (mic gets class `off` when muted) |
| `status` (with a `<b>` inside), `timer` | connection status (`data-mode`: idle/busy/live/speaking), session time |
| `lesson-title` | current lesson title |
| `whiteboard` | container the whiteboard SVG is drawn into |
| `board-empty`, `board-loading`, `board-loading-text`, `board-clear` | whiteboard empty state, loading pill, wipe button |
| `steps`, `step-count`, `step-title`, `step-dots` | step progress |
| `panel`, `panel-btn`, `panel-close`, `panel-count` | side panel, its toggle, close, unread badge |
| `board`, `board-empty-cards`, `clear-btn` | side-panel card list, its empty text, clear button |
| `caption`, `you-said` | Ada's caption, learner's last words |
| `ask-form`, `ask-input` | text input form |
| `error` | error toast |
| `.chip[data-topic]` | quick topic buttons |

Whiteboard drawing colours (in `src/whiteboard.js`): ink #1f2430, blue #2563eb, red #dc2626, green #15803d,
gray #6b7280; handwriting font Caveat. Board coordinates are 1600 × 900.
