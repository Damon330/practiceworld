// The board tools, shared by the browser (Realtime voice) and the server (GPT-Live backend).
// Same list as EMOTIONS in @keyframelabs/sdk; kept here so the server needn't load the browser SDK.
export const EMOTIONS = ['neutral', 'happy', 'sad', 'angry', 'surprised', 'concerned', 'confused', 'disgusted', 'excited', 'scared', 'skeptical'];

export const TOOLS = [
  {
    type: 'function',
    name: 'write_on_board',
    description: 'Put short notes on the board next to the tutor, in Markdown: a title, key points, steps, a formula or a small table. Use it whenever something new is explained.',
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
    description: 'Have an assistant create code, an animation/motion graphic, or a diagram on the board. It takes several seconds and appears on its own; the call returns at once.',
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
    description: 'Clear the board, for example when starting a new topic.',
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
