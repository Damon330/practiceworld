import test from 'node:test';
import assert from 'node:assert/strict';
import { readFiles, sections, sample, lessonText } from './src/material.js';
import plan from './api/plan.js';

test('document validation and ordering', async () => {
  const file = (name, text) => new File([text], name);
  await assert.rejects(
    readFiles([file('clip.mp4', 'x')], () => {}),
    /Unsupported/,
  );
  await assert.rejects(
    readFiles([{ name: 'big.pdf', size: 26 * 1024 * 1024 }], () => {}),
    /25 MB/,
  );
  await assert.rejects(
    readFiles([file('empty.txt', '  ')], () => {}),
    /No text/,
  );
  const sources = await readFiles([file('one.md', 'Hello'), file('two.txt', 'World')], () => {});
  assert.equal(lessonText({ sources }, { from: 2, to: 2 }), 'World');
});
test('large source sampling includes end of course and stays within context budgets', () => {
  const sources = [{ text: 'first ' + 'z'.repeat(2500000) + ' last' }];
  const parts = sections(sources);
  const samples = sample(parts, 46000);
  assert.ok(samples.join('').length <= 46000);
  assert.ok(samples[0].startsWith('first'));
  assert.match(samples.at(-1), /last$/);
  assert.ok(lessonText({ sources }, { from: 1, to: parts.length }).length <= 12000);
});
async function request(body, modelResult, code = 'test') {
  const response = {
    once() {},
    setHeader() {},
    writeHead(status) {
      this.statusCode = status;
    },
    end(value) {
      this.data = JSON.parse(value);
    },
  };
  const original = global.fetch;
  const env = process.env;
  try {
    process.env = { ...env, OPENAI_API_KEY: 'fixture', ACCESS_CODE: 'test' };
    global.fetch = async (_, options) => {
      response.input = JSON.parse(options.body);
      // Mirror OpenAI: json_object output needs "json" in the input messages.
      if (response.input.text?.format?.type === 'json_object' && !/json/i.test(response.input.input))
        return Response.json({ error: { message: "input must contain the word 'json'" } }, { status: 400 });
      return Response.json({
        output: [{ content: [{ type: 'output_text', text: JSON.stringify(modelResult) }] }],
      });
    };
    await plan({ method: 'POST', headers: { 'x-access-code': code }, body }, response);
    return response;
  } finally {
    process.env = env;
    global.fetch = original;
  }
}
test('planner protects access before sending excerpts', async () => {
  const result = await request({ parts: ['sample'] }, null, 'bad');
  assert.equal(result.statusCode, 401);
  assert.equal(result.input, undefined);
});
test('planner rejects invented or incomplete section ranges', async () => {
  const body = { parts: ['one', 'two'] };
  const lesson = { title: 'Learn', goal: 'Understand', minutes: 4, from: 1, to: 2 };
  const course = { title: 'Example', summary: 'An example', lessons: [lesson] };
  const r = await request(body, course);
  assert.equal(r.input.model, 'gpt-6-luna');
  assert.deepEqual(r.data, course);
  for (const to of [0, 1, 3]) {
    lesson.to = to;
    assert.equal((await request(body, course)).statusCode, 502);
  }
});
test('check requires a boolean and feedback', async () => {
  const body = { question: 'How many?', answer: 'Three', context: 'A triangle has three sides.' };
  const grade = { correct: true, feedback: 'Yes, three sides.' };
  assert.deepEqual((await request(body, grade)).data, grade);
  assert.equal((await request(body, { correct: 'yes' })).statusCode, 502);
});

import { acceptsOrigin, attachLiveRelay, sessionStart } from './lib/live-relay.js';
import { createServer } from 'node:http';
import { once } from 'node:events';
import WebSocket from 'ws';

test('voice relay permits only same host or local Avatar Tutor preview', () => {
  const preview = 'http://avatar-tutor.orca.localhost:52268';
  assert.ok(acceptsOrigin('https://example.com', 'example.com', '192.0.2.2'));
  assert.ok(acceptsOrigin(preview, '127.0.0.1:3000', '127.0.0.1'));
  assert.ok(acceptsOrigin(preview, 'localhost:3000', '::ffff:127.0.0.1'));
  assert.equal(acceptsOrigin(preview, 'example.com', '127.0.0.1'), false);
  assert.equal(acceptsOrigin(preview, 'localhost:3000', '192.0.2.2'), false);
  for (const origin of ['null', undefined, 'http://else.orca.localhost:52268', 'https://example.com']) {
    assert.equal(acceptsOrigin(origin, 'localhost:3000', '127.0.0.1'), false);
  }
});

test('local preview can check voice without a provider connection', async (t) => {
  const server = createServer();
  attachLiveRelay(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const client = new WebSocket('ws://127.0.0.1:' + server.address().port + '/api/live/check', {
    origin: 'http://avatar-tutor.orca.localhost:52268',
  });
  const [message] = await once(client, 'message');
  assert.equal(message.toString(), 'ready');
  await once(client, 'close');
});

import { Jobs, toolError } from './lib/classroom.js';
import whiteboard from './api/whiteboard.js';

test('course tools cannot open unrelated content, quick visuals require intent', () => {
  const backend = (course) => sessionStart({}, course).session.delegation.responses;
  assert.equal(backend(true).parallel_tool_calls, true);
  assert.deepEqual(
    backend(true)
      .tools.map((t) => t.name)
      .sort(),
    ['get_classroom_state', 'set_emotion'],
  );
  for (const name of ['create_visual', 'teach_on_whiteboard']) {
    assert.ok(toolError(name, {}, false));
    const args = { intent: 'accepted', kind: 'chart', request: 'Show data' };
    assert.ok(toolError(name, args, true));
    assert.equal(toolError(name, args, false), undefined);
  }
});

test('course grading requires a genuine attempt', async () => {
  const body = {
    curriculum: { lesson: 'Sort' },
    question: 'Which number is larger?',
    answer: 'Change subject',
  };
  const grade = { correct: false, feedback: 'Try again' };
  for (const response of [{ attempted: false }, grade]) {
    assert.deepEqual((await request(body, response)).data, { attempted: false });
  }
  const attempt = { ...grade, attempted: true };
  assert.deepEqual((await request({ ...body, answer: 'five' }, attempt)).data, attempt);
});

test('concurrent emotion is sent before generation finishes and superseded jobs are cancelled', async () => {
  const jobs = new Jobs(),
    events = [],
    sent = [];
  globalThis.HTMLElement = class {};
  try {
    const { LiveTutorAgent } = await import('./src/live-agent.js');
    let release;
    const wait = new Promise((resolve) => {
      release = resolve;
    });
    const agent = new LiveTutorAgent(() =>
      jobs.start(
        'display',
        async (signal) => {
          await wait;
          signal.throwIfAborted();
          events.push('stale');
        },
        assert.fail,
      ),
    );
    agent.send = (msg) => sent.push(msg);
    agent.on('emotion', (emotion) => events.push(emotion));
    const call = (name) =>
      agent.onBackendEvent('turn', {
        type: 'response.output_item.done',
        item: { type: 'function_call', name, call_id: name, arguments: JSON.stringify({ emotion: 'happy' }) },
      });
    call('create_visual');
    await Promise.resolve();
    call('set_emotion');
    assert.deepEqual(events, ['happy']);
    assert.deepEqual(jobs.pending, ['display']);
    assert.equal(JSON.parse(sent[0].item.output).status, 'queued');
    assert.equal(JSON.parse(sent[1].item.output).ok, true);
    jobs.start('display', () => events.push('current'), assert.fail);
    release();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(events, ['happy', 'current']);
    assert.deepEqual(jobs.pending, []);
  } finally {
    delete globalThis.HTMLElement;
  }
});

test('course interruptions require explicit related scope before any content is displayed', async () => {
  const env = process.env,
    original = global.fetch;
  try {
    process.env = { ...env, OPENAI_API_KEY: 'fixture', ACCESS_CODE: 'test' };
    for (const scope of ['redirect', null, 'related']) {
      const output = [];
      const delta = [
        ...(scope ? [{ scope }] : []),
        { display: 'voice', say: 'Compare the pair', emotion: 'happy' },
      ]
        .map((x) => JSON.stringify(x))
        .join('\n');
      global.fetch = async () =>
        new Response(
          [{ type: 'response.output_text.delta', delta }, { type: 'response.completed' }]
            .map((x) => 'data: ' + JSON.stringify(x) + '\n\n')
            .join(''),
        );
      await whiteboard(
        {
          method: 'POST',
          headers: { 'x-access-code': 'test' },
          body: { topic: 'Sort', curriculum: { lesson: 'Sort' }, mode: 'continue', question: 'Why?' },
        },
        {
          setHeader() {},
          on() {},
          write(line) {
            output.push(JSON.parse(line));
          },
          end() {},
        },
      );
      assert.deepEqual(
        output.map((o) => o.type),
        [scope === 'related' ? 'step' : 'redirect', 'done'],
      );
    }
  } finally {
    process.env = env;
    global.fetch = original;
  }
});
