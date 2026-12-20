// The board tools, shared by the browser (Realtime voice) and the server (GPT-Live backend).
// Same list as EMOTIONS in @keyframelabs/sdk; kept here so the server needn't load the browser SDK.
export const EMOTIONS = ['neutral', 'happy', 'sad', 'angry', 'surprised', 'concerned', 'confused', 'disgusted', 'excited', 'scared', 'skeptical'];

export const TOOLS = [
  {
    type: 'function',
    name: 'teach_on_whiteboard',
    description: 'Teach a topic step by step on the main whiteboard: it is planned, then written and drawn as handwriting while Ada narrates each step. Use it to explain any new idea. Returns at once; the steps follow by themselves.',
    parameters: {
      type: 'object',
      properties: {
        topic: { type: 'string', description: 'Exactly what to teach, specific enough to plan 5-8 steps (e.g. "how bubble sort swaps neighbours, with the list 5 1 4 2").' },
      },
      required: ['topic'],
    },
  },
  {
    type: 'function',
    name: 'write_on_board',
    description: 'Save a short Markdown note card in the side panel: a title, key points, steps, a formula or a small table. Use it for a summary worth keeping.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short heading for the note' },
        markdown: { type: 'string', description: 'The note body in Markdown. Keep it brief.' },
      },
      required: ['title', 'markdown'],
    },
  },
  {
    type: 'function',
    name: 'create_visual',
    description: 'Have an assistant create example code, an animation/motion graphic, or a rich diagram in the side panel. It takes several seconds and appears on its own; the call returns at once.',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['code', 'animation', 'diagram'] },
        title: { type: 'string', description: 'Short title shown on the board' },
        request: { type: 'string', description: 'Exactly what to make, with enough detail (language, steps to animate, labels).' },
      },
      required: ['kind', 'title', 'request'],
    },
  },
  {
    type: 'function',
    name: 'clear_board',
    description: 'Wipe the whiteboard, for example when starting a new topic.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'set_emotion',
    description: "Set the tutor's facial expression to match the tone of what she is saying.",
    parameters: {
      type: 'object',
      properties: { emotion: { type: 'string', enum: EMOTIONS } },
      required: ['emotion'],
    },
  },
];
