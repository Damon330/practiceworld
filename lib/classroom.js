export const VISUALS = ['code', 'diagram', 'animation', 'simulation', 'chart'];
export const INTENTS = ['requested', 'accepted'];
export const ACTIONS = ['conversation', 'previous', 'pause', 'play', 'replay', 'next', 'back'];
export const COURSE_TOOLS = new Set(['set_emotion', 'get_classroom_state']);

export function toolError(name, args, course) {
  if (course && !COURSE_TOOLS.has(name))
    return 'Stay with the selected curriculum. Await the current lesson step.';
  if (['create_visual', 'teach_on_whiteboard'].includes(name) && !INTENTS.includes(args.intent))
    return 'Ask before opening a display. Wait for the learner to agree.';
  if (name === 'create_visual' && (!VISUALS.includes(args.kind) || !args.request?.trim?.()))
    return 'A supported visual format and a description are required.';
  if (name === 'control_display' && !ACTIONS.includes(args.action)) return 'Unknown display action.';
}

export function courseFocus(course, lesson) {
  return {
    course: course.title,
    lesson: lesson.title,
    goal: lesson.goal,
    position: course.lessons.indexOf(lesson) + 1,
    total: course.lessons.length,
    step: lesson.session?.steps[lesson.session.index]?.title || lesson.title,
  };
}

// Slow work runs separately from short actions (such as facial expressions).
// Each job owns a cancellation signal. Only its current owner can publish the result.
export class Jobs {
  #running = new Map();
  get pending() {
    return [...this.#running.keys()];
  }
  cancel(channel) {
    this.#running.get(channel)?.abort();
    this.#running.delete(channel);
  }
  clear() {
    for (const key of this.pending) this.cancel(key);
  }
  start(channel, work, onError) {
    this.cancel(channel);
    const controller = new AbortController();
    this.#running.set(channel, controller);
    const { signal } = controller;
    Promise.resolve()
      .then(() => {
        signal.throwIfAborted();
        return work(signal);
      })
      .catch((error) => {
        if (!signal.aborted) onError(error);
      })
      .finally(() => {
        if (this.#running.get(channel) === controller) this.#running.delete(channel);
      });
    return { ok: true, status: 'queued', channel };
  }
}
