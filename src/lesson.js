import { post, api, showError } from './ui.js';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function stream(body, signal, receive) {
  const response = await post('/api/whiteboard', body, signal);
  if (!response.ok || !response.body) throw Error('The board is unavailable. Please reconnect.');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '',
    done = false;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    buffer += part.value;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const item = JSON.parse(line);
      if (item.type === 'error') throw Error('Ada could not prepare the board. Try again.');
      if (item.type === 'done') done = true;
      else receive(item);
    }
  }
  if (!done) throw Error('The board connection was interrupted.');
}

// Store only the drawing instructions and progress. Voice and video stay live.
export class Lesson {
  constructor({
    board,
    agent,
    context,
    session,
    update,
    loading,
    step,
    title,
    caption,
    complete,
    fail,
    curriculum,
    present,
    finished,
  }) {
    Object.assign(this, {
      board,
      agent,
      curriculum,
      present,
      finished,
      context,
      session,
      update,
      loading,
      step,
      title,
      caption,
      complete,
      fail,
    });
    this.controller = new AbortController();
    this.signal = this.controller.signal;
    this.questions = [];
    this.paused = false;
    this.checking = false;
    this.speaking = !!agent?.inTurn;
    this.lastSpeech = 0;
    this.onStart = () => {
      this.speaking = true;
    };
    this.onEnd = () => {
      this.speaking = false;
      this.lastSpeech = Date.now();
    };
    agent?.on('turnStart', this.onStart);
    agent?.on('turnEnd', this.onEnd);
    agent?.on('interrupted', this.onEnd);
  }
  stop() {
    this.controller.abort();
    this.detach();
    this.board.paused = false;
    this.board.instant = false;
    this.board.clear();
  }
  detach() {
    this.agent?.off('turnStart', this.onStart);
    this.agent?.off('turnEnd', this.onEnd);
    this.agent?.off('interrupted', this.onEnd);
  }
  pause(value) {
    this.paused = value;
    this.board.paused = value || this.hearing;
    this.agent?.notify(
      value ? 'Pause now. Stay silent until the next board message.' : 'Resume. Wait for board instructions.',
    );
    if (value) this.repeat = true;
  }
  listening(value) {
    this.hearing = value;
    this.board.paused = this.paused || value;
  }
  input(text) {
    if (this.paused || this.signal.aborted || this.grading) return;
    if (!this.curriculum) return;
    if (this.checking) this.answer = text;
    else {
      this.questions.push(text);
      if (this.presenting) {
        // Invalidate the unfinished drawing and replay this step after the answer.
        this.interrupted = true;
        this.board.token++;
        this.board.hidePen();
      }
    }
  }
  async ready() {
    while ((this.paused || this.hearing) && !this.signal.aborted) await delay(100);
    this.signal.throwIfAborted();
  }
  async speak(message, fallback, ops = []) {
    await this.ready();
    this.repeat = false;
    if (!this.agent) {
      this.caption(fallback);
      await this.board.playOps(ops);
      return;
    }
    // Wait for existing speech (including the greeting) before requesting a new turn.
    const until = Date.now() + 20000;
    while ((this.speaking || Date.now() - this.lastSpeech < 350) && Date.now() < until) {
      await delay(80);
      await this.ready();
    }
    const before = this.lastSpeech;
    this.agent.notify(message, true);
    const drawing = this.board.playOps(ops);
    const start = Date.now();
    while (
      !this.repeat &&
      this.lastSpeech === before &&
      Date.now() - start < (this.speaking ? 35000 : 10000)
    ) {
      if (this.interrupted && this.presenting) break;
      await delay(80);
      await this.ready();
    }
    await drawing;
    await this.ready();
    if (this.repeat && !this.interrupted) await this.speak(message, fallback);
  }
  async draw(item, index) {
    await this.ready();
    this.present(item);
    this.board.instant = item.display === 'diagram';
    const prefix = index == null ? 'Follow-up' : 'Board step ' + (index + 1);
    await this.speak(
      prefix +
        ': ' +
        item.title +
        '. ' +
        item.say +
        ' Explain just this in your own words in 1–2 sentences as the learner follows along. ' +
        (this.checking
          ? 'Ask the check question, then listen. Wait for the feedback message before commenting.'
          : ''),
      item.say,
      item.ops,
    );
  }
  async respond() {
    const { board, session } = this;
    while (this.questions.length) {
      await this.ready();
      const question = this.questions.shift();
      this.loading('Checking against the lesson…');
      const answer = [];
      const snapshot = [...board.objects.values()].map((o) => o.op);
      try {
        await stream(
          {
            topic: session.topic,
            context: this.context,
            mode: 'continue',
            curriculum: { ...this.curriculum, step: session.steps[session.index]?.title },
            question,
            board: board.getState(),
          },
          this.signal,
          (item) => {
            if (item.type === 'step') answer.push(item);
          },
        );
        this.loading('');
        if (!answer.length) await this.redirect();
        for (const item of answer) await this.draw(item, null);
        await delay(900);
        await this.ready();
        await restore(board, snapshot);
      } catch (e) {
        this.signal.throwIfAborted();
        showError('Couldn’t check that question. Returning to the lesson.');
        await this.redirect();
      } finally {
        if (!this.signal.aborted) this.loading('');
      }
    }
  }
  async redirect(check = '') {
    const focus = this.session.steps[this.session.index]?.title || this.curriculum.lesson;
    const text = check ? 'Let’s return to our check. ' + check : 'Let’s come back to ' + focus + '.';
    this.caption(text);
    await this.speak('Redirect. Say only this short reminder, without answering the tangent: ' + text, text);
  }
  async run() {
    const s = this.session;
    try {
      this.loading('Ada is planning the lesson…');
      this.title(s.title || s.topic);
      const previous = s.steps.slice(0, s.index);
      // An interrupted stream can be rebuilt from the topic and the covered steps.
      if (!s.finished) {
        s.steps = previous.slice();
        const topic =
          s.topic +
          (previous.length
            ? ' Continue from the following completed steps on the board. Do not repeat them. Use new object IDs. ' +
              previous.map((i) => i.title).join(', ')
            : '');
        stream(
          { topic, curriculum: this.curriculum, context: this.context, board: snapshotFor(previous) },
          this.signal,
          (item) => {
            if (this.signal.aborted) return;
            if (item.type === 'title') {
              s.title = item.title;
              this.title(s.title);
            }
            if (item.type === 'step') s.steps.push(item);
          },
        )
          .then(() => {
            if (!this.signal.aborted) {
              s.finished = true;
              this.update();
            }
          })
          .catch((e) => (this.failure = e));
      }
      await restore(
        this.board,
        previous.flatMap((i) => i.ops),
      );
      while (true) {
        await this.ready();
        if (this.failure) throw this.failure;
        if (this.questions.length) await this.respond();
        const item = s.steps[s.index];
        if (!item || (!s.finished && s.steps.length === s.index + 1)) {
          if (s.finished) break;
          await delay(100);
          continue;
        }
        this.checking = !!this.curriculum && s.finished && s.index === s.steps.length - 1;
        this.loading('');
        this.step(s.index, s.steps.length, s.finished, item.title);
        this.presenting = true;
        this.interrupted = false;
        const before = [...this.board.objects.values()].map((o) => o.op);
        await this.draw(item, s.index);
        this.presenting = false;
        if (this.interrupted) {
          await this.respond();
          await restore(this.board, before);
          continue;
        }
        if (this.checking) break;
        await this.respond();
        s.index++;
        this.update();
        if (s.index === s.steps.length && !s.finished) this.loading('Preparing the next step…');
      }
      this.signal.throwIfAborted();
      if (!this.curriculum) {
        this.loading('');
        this.finished();
        return;
      }
      const final = s.steps[s.index];
      if (!final) throw Error('Incomplete lesson. Try again.');
      const question = final.check || final.say;
      this.caption(question);
      this.loading('');
      while (true) {
        while (!this.answer) {
          await this.ready();
          await delay(120);
        }
        await this.ready();
        const answer = this.answer;
        this.grading = true;
        this.loading('Checking your answer…');
        try {
          const context = s.steps.map((i) => i.say).join('\n') + '\n' + this.context;
          const { r, data } = await api(
            '/api/plan',
            { question, answer, context, curriculum: this.curriculum },
            this.signal,
          );
          if (r.ok && data.attempted !== true) {
            this.loading('');
            this.answer = null;
            await this.redirect(question);
            this.grading = false;
            continue;
          }
          if (!r.ok || typeof data.correct !== 'boolean') throw Error();
          this.loading('');
          this.caption(data.feedback);
          await this.speak('Give this feedback now and finish warmly: ' + data.feedback, data.feedback);
          await delay(this.agent ? 850 : 0);
          this.signal.throwIfAborted();
          this.complete({ question, answer, correct: data.correct, feedback: data.feedback });
          return;
        } catch {
          this.signal.throwIfAborted();
          this.answer = null;
          this.grading = false;
          this.loading('');
          showError('Could not check your answer. Please say it again.');
          this.agent?.notify('Please ask the learner to repeat their answer.', true);
        }
      }
    } catch (e) {
      if (!this.signal.aborted) this.fail(e.message);
    }
  }
}
function snapshotFor(steps) {
  return steps.flatMap((i) => i.ops).slice(-60);
}
export async function restore(board, ops) {
  board.clear();
  const token = board.token;
  board.instant = true;
  try {
    for (let i = 0; i < ops.length && token === board.token; i += 20)
      await board.playOps(ops.slice(i, i + 20));
  } finally {
    board.instant = false;
  }
}
