// The board tools, shared by the browser (Realtime voice) and the server (GPT-Live backend).
// Same list as EMOTIONS in @keyframelabs/sdk; kept here so the server needn't load the browser SDK.
export const EMOTIONS = [
  'neutral',
  'happy',
  'sad',
  'angry',
  'surprised',
  'concerned',
  'confused',
  'disgusted',
  'excited',
  'scared',
  'skeptical',
];

import { VISUALS, INTENTS, ACTIONS } from './classroom.js';
const intent = {
  type: 'string',
  enum: INTENTS,
  description:
    'requested for a direct visual request, accepted only after the learner agreed to a suggestion.',
};
export const TOOLS = [
  {
    type: 'function',
    name: 'teach_on_whiteboard',
    description:
      'Teach a topic step by step on the main whiteboard: it is planned, then written and drawn as handwriting while Ada narrates each step. Only after an explicit request or acceptance. Never for a simple question. Returns at once; the steps follow by themselves.',
    parameters: {
      type: 'object',
      properties: {
        intent,
        topic: {
          type: 'string',
          description:
            'Exactly what to teach, specific enough to plan 1-3 steps (e.g. "how bubble sort swaps neighbours, with the list 5 1 4 2").',
        },
      },
      required: ['topic', 'intent'],
    },
  },
  {
    type: 'function',
    name: 'write_on_board',
    description:
      'Save a short Markdown note card in the side panel: a title, key points, steps, a formula or a small table. Use it for a summary worth keeping.',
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
    description:
      'Have an assistant create example code, an animation/motion graphic, or a rich diagram on the main display. Use set_emotion alongside it when appropriate. It takes several seconds and appears on its own; the call returns at once.',
    parameters: {
      type: 'object',
      properties: {
        intent,
        kind: { type: 'string', enum: VISUALS },
        title: { type: 'string', description: 'Short title shown on the board' },
        request: {
          type: 'string',
          description: 'Exactly what to make, with enough detail (language, steps to animate, labels).',
        },
      },
      required: ['kind', 'title', 'request', 'intent'],
    },
  },
  {
    type: 'function',
    name: 'get_classroom_state',
    description: 'Read the main display, lesson, current step, playback and pending work.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function',
    name: 'control_display',
    description:
      'Return to conversation, restore the previous display, pause, play, replay or step through an animation.',
    parameters: {
      type: 'object',
      properties: { action: { type: 'string', enum: ACTIONS } },
      required: ['action'],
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
    description: 'React naturally alongside other tools without waiting for a visual.',
    parameters: {
      type: 'object',
      properties: { emotion: { type: 'string', enum: EMOTIONS } },
      required: ['emotion'],
    },
  },
];
