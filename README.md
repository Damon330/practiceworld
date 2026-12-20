# Avatar Tutor

Ada teaches by voice and draws each lesson on a whiteboard. Start a quick lesson and say a topic, or upload PDF, DOCX, PPTX, TXT and Markdown files together. The browser extracts text, OpenAI plans lessons and the learner edits the plan before starting.

## Run locally

Use Node 22.22 or newer. Run `npm ci`, then `npm run dev` and open http://localhost:3000. For a production build use `npm run build` and `npm start`. Use a Node host with WebSockets such as Render. The live relay is incompatible with a serverless Vercel deployment.

Set KEYFRAME_API_KEY and OPENAI_API_KEY in a private .env file or the host environment. Optional ACCESS_CODE protects the endpoints. The code is remembered for this tab. Use TUTOR_HOST=127.0.0.1 to restrict a local server to this computer. Never put credentials into public assets.

- The voice relay defaults to gpt-live-1.2 with gpt-6-luna for tool delegation. OPENAI_VOICE_MODEL, OPENAI_LIVE_BACKEND_MODEL, OPENAI_VOICE and OPENAI_SPEECH_EAGERNESS configure the relay.
- KEYFRAME_PERSONA selects the avatar. A session starts after microphone permission and consumes provider minutes. The classroom uses the shorter of five minutes and LIVE_MAX_MINUTES (relay default 10). Pause leaves the connection and countdown running. End lesson disconnects.
- The planner and spoken answer check use gpt-6-luna. OPENAI_BOARD_MODEL defaults to gpt-6-luna. The optional side panel uses OPENROUTER_MODEL with OPENROUTER_API_KEY, otherwise OPENAI_GENERATOR_MODEL with OpenAI. Generated HTML runs in a sandboxed iframe.
- Course text, edits, progress, saved drawing steps and check results stay in IndexedDB in this browser profile and origin. Clearing site data removes them. Quick lessons resume in the active classroom only. Avatar size and position use localStorage.
- Extraction runs locally. Course excerpts, questions and answer transcripts are sent to the configured AI services for processing. Long material is sampled across sections. Uploads allow 25 MB at a time, up to 40 files and 3 million extracted characters per course. Image-only scans require a text version.
- Use the round avatar's lower-right handle to resize. Drag the circle to move it or use arrow keys and +/- while focused. The face button resets it. Captions are read-only.

## Verification

Run `npm test` for offline document, excerpt, planning, access and grading tests. For browser-only tests leave keys unset, open Quick lesson and use window.tutorBoard.whiteboard.playOps with synthetic drawing commands. Avoid calls to /api/session with real credentials while testing the UI.

For live testing, use headphones and allow microphone access. Start a short course, interrupt Ada while she draws, check that she answers on the board and returns to the current step. Pause and resume, end and reconnect, then answer the final question aloud. Check the replay and reload to confirm course progress.

The whiteboard protocol is adapted from [whiteboard-ai-tutor](https://github.com/molly554/whiteboard-ai-tutor) (MIT).
