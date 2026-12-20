import { $, icon, icons, escapeHtml as esc, showError, promptCard, api } from './ui.js';
import { readFiles, sample, sections } from './material.js';
import { list, save, remove } from './storage.js';

const root = $('pages');
const svg = (paths) =>
  '<svg viewBox="0 0 80 80" fill="none" stroke="#34382f" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  paths +
  '</svg>';
const book = svg(
  '<path fill="#6b9078" d="M6 17Q21 12 39 24Q54 11 74 16L73 63Q56 60 40 69Q25 60 6 63Z"/><path fill="#fff9e9" d="M10 11Q27 8 40 21Q55 8 70 10L69 57Q54 56 40 65Q23 54 11 57Z"/><path d="M40 21V65M17 22l15 5m-15 4 14 4m17-8q9-5 15-5m-14 13 14-5"/><path fill="#d4784d" d="M50 15l1 26 5-6 5 4-2-27Z"/>',
);
const notes = svg(
  '<path fill="#f3be62" d="M13 15L60 7l8 52-43 11Z"/><path fill="#fffaf1" d="M19 10l45 4-3 55-46-4Z"/><path d="M28 6l-1 10m11-9-1 10m12-9-1 10m10-9-1 10M25 28l3 4 6-8m-10 16 3 4 6-8M23 52l3 4 6-8m7-18 17 1m-18 11 14 1m-15 11 12 1"/>',
);
const board = svg(
  '<path fill="#d3a477" d="M8 14l63-2 1 43-63 2Z"/><path fill="#fffaf0" d="M13 19l53-2 1 33-53 2Z"/><path d="M27 57l-8 14m33-15 9 14M37 13l1-7M21 41l12-11 10 8 15-14m-10 1 10-1-1 9" /><path stroke="#c46643" d="M16 8l-4-5m-3 8-6-1m70 51 4 4"/>',
);
const covers = [book, notes, board];
const button = (id, label, symbol, cls = '') =>
  '<button class="' + cls + '" id="' + id + '">' + (symbol ? icon(symbol) : '') + label + '</button>';
function page(content, back) {
  $('app').hidden = true;
  root.hidden = false;
  root.innerHTML =
    '<header class="site">' +
    (back
      ? button('back', 'My courses', 'arrow-left', 'plain')
      : '<button class="brand plain" id="back">' + book + 'Avatar Tutor</button>') +
    '<small>' +
    icon('monitor') +
    'Saved in this browser</small></header><main class="wrap">' +
    content +
    '</main>';
  $('back').onclick = back || home;
  icons();
  scrollTo(0, 0);
}
const done = (c) => c.lessons.filter((l) => l.result).length;
const next = (c) => c.lessons.find((l) => !l.result && l.session) || c.lessons.find((l) => !l.result);
export const progress = (c) =>
  '<div class="flex"><progress value="' +
  done(c) +
  '" max="' +
  (c.lessons.length || 1) +
  '"></progress><small>' +
  done(c) +
  ' / ' +
  c.lessons.length +
  '</small></div>';
let enter;
export function init(open) {
  enter = open;
  home();
}
const actions =
  '<div class="actions">' +
  button('upload', 'Upload a course', 'upload', 'primary') +
  button('quick', 'Quick lesson', 'audio-lines') +
  '</div>';
export async function home() {
  let courses = [];
  try {
    courses = (await list()).sort((a, b) => b.updated - a.updated);
  } catch {
    showError('Browser storage unavailable. Enable site storage for courses.');
  }
  if (!courses.length) {
    page(`<section class="hero"><div>
      <div class="script">Hi, I’m Ada!</div>
      <h1>Your notes,<br><span>brought to life<svg viewBox="0 0 430 22" fill="none"><path d="M4 15Q170 -4 425 11Q255 6 115 18" stroke="#e6ad50" stroke-width="5" stroke-linecap="round"/></svg></span>.</h1>
      <p>Upload your course and I’ll teach it out loud, drawing on the whiteboard as we go. Just speak up whenever you have a question.</p>
      ${actions}<small>PDF, Word, PowerPoint or text · No account needed</small></div>
      <img src="/study.svg" alt="A steaming mug resting on a stack of books"></section>
      <div class="how">How it works</div>
      <section class="grid">${[
        ['Bring your material', 'Upload notes, slides or a whole textbook.'],
        ['Make a plan', 'Edit the lessons Ada creates for you.'],
        ['Learn with Ada', 'Follow the board and ask questions by voice.'],
      ]
        .map(
          ([title, text], i) =>
            '<article class="box guide"><span class="script">0' +
            (i + 1) +
            '</span>' +
            covers[i] +
            '<h3>' +
            title +
            '</h3><p>' +
            text +
            '</p></article>',
        )
        .join('')}</section>`);
  } else {
    page(
      '<span class="script">Welcome back!</span><div class="flex between"><h1>My courses</h1>' +
        actions +
        '</div><section class="grid">' +
        courses
          .map(
            (c, i) => `
      <article class="box course stack"><div class="cover dots">${covers[i % 3]}</div>
      <h3>${esc(c.title)}</h3>${progress(c)}
      <small>${c.lessons.length} lessons · Last opened ${new Date(c.updated).toLocaleDateString()}</small>
      <div class="actions">${button('open' + i, done(c) === c.lessons.length ? 'Review plan' : next(c)?.session || done(c) ? 'Continue' : 'Start course', 'arrow-right', 'primary')}${button('rename' + i, 'Rename', null, 'plain')}${button('delete' + i, 'Delete', null, 'plain')}</div></article>`,
          )
          .join('') +
        '</section>',
    );
    courses.forEach((c, i) => {
      $('open' + i).onclick = async () => {
        c.updated = Date.now();
        await save(c);
        plan(c);
      };
      $('rename' + i).onclick = () => rename(c, home);
      $('delete' + i).onclick = async () => {
        if (
          await promptCard(
            'Delete course?',
            c.title + ' and its saved progress will be removed from this browser.',
            [],
            'Delete',
          )
        ) {
          await remove(c.id);
          home();
        }
      };
    });
  }
  $('quick').onclick = () => enter();
  $('upload').onclick = () => upload();
}
async function rename(c, render) {
  const answer = await promptCard('Rename course', '', [['Course title', c.title]]);
  if (answer) {
    c.title = answer[0];
    await save(c);
    render(c);
  }
}
function upload(c, regenerate = false) {
  const controller = new AbortController();
  const back = () => {
    controller.abort();
    c ? plan(c) : home();
  };
  const label = c ? 'Add files' : 'Upload a course';
  page(
    '<section class="box dots upload stack" id="drop"><div class="script">Let’s get started</div><h1>' +
      label +
      '</h1><div id="state" class="stack"></div></section>',
    back,
  );
  $('back').lastChild.textContent = c ? 'Back to plan' : 'My courses';
  const state = $('state'),
    drop = $('drop');
  let busy = false;
  function choose(message = '') {
    busy = false;
    state.innerHTML =
      '<p role="alert">' +
      esc(message) +
      '</p><p>Drop your files here or choose them from your device.</p><input type="file" multiple hidden accept=".pdf,.docx,.pptx,.txt,.md" id="files">' +
      button('pick', 'Choose files', 'upload', 'primary') +
      '<small>PDF, DOCX, PPTX, TXT or MD · 25 MB per upload</small><small>Text is extracted here. Excerpts are sent to OpenAI to plan and teach lessons.</small>';
    icons();
    $('pick').onclick = () => $('files').click();
    $('files').onchange = (e) => read([...e.target.files]);
  }
  function loading(message, detail) {
    state.innerHTML =
      '<span class="spinner"></span><h3 role="status">' +
      esc(message) +
      '</h3><p>' +
      esc(detail) +
      '</p>' +
      button('cancel', 'Cancel');
    $('cancel').onclick = back;
  }
  async function read(files) {
    if (busy) return;
    busy = true;
    try {
      const sources = [
        ...(c?.sources || []),
        ...(await readFiles(files, (name) => {
          controller.signal.throwIfAborted();
          loading('Reading ' + name, 'Extracting text in this browser…');
        })),
      ];
      controller.signal.throwIfAborted();
      sections(sources);
      if (c && !(await confirmReplace())) return back();
      await generate(sources);
    } catch (e) {
      if (!controller.signal.aborted) choose(e.message);
    }
  }
  async function generate(sources) {
    busy = true;
    loading('Ada is planning your lessons…', 'Usually 10–30 seconds. Larger courses can take longer.');
    try {
      const { r, data } = await api(
        '/api/plan',
        { parts: sample(sections(sources), 46000) },
        controller.signal,
      );
      if (!r.ok || !data.lessons?.length) throw Error(data.error || 'No lessons returned.');
      controller.signal.throwIfAborted();
      const course = { ...data, id: c?.id || crypto.randomUUID(), sources, updated: Date.now() };
      await save(course);
      if (!controller.signal.aborted) plan(course);
    } catch (e) {
      if (controller.signal.aborted) return;
      state.innerHTML =
        '<h3>Planning didn’t finish</h3><p>' +
        esc(e.message) +
        '</p>' +
        button('retry', 'Retry planning', null, 'primary') +
        ' ' +
        button('cancel', 'Cancel');
      $('retry').onclick = () => generate(sources);
      $('cancel').onclick = back;
    }
  }
  drop.ondragover = (e) => e.preventDefault();
  drop.ondrop = (e) => {
    e.preventDefault();
    read([...e.dataTransfer.files]);
  };
  if (regenerate) generate(c.sources);
  else choose();
}
const confirmReplace = () =>
  promptCard(
    'Replace your lesson plan?',
    'A new plan will replace your edits, completed lessons and saved boards after planning succeeds.',
    [],
    'Replace plan',
  );
export function plan(c) {
  const lessons = c.lessons,
    target = next(c);
  const oldScroll = scrollY;
  const editing = !!$('lessons') && !root.hidden;
  page(
    `<div class="plan"><section class="stack"><div class="flex"><h1>${esc(c.title)}</h1>${button('rename', 'Edit', 'pencil', 'plain')}</div>
    <p>${esc(c.summary)}</p><div class="actions">${c.sources.map((f) => '<small>' + esc(f.name) + '</small>').join('')}${button('addfile', 'Add file', 'plus')}</div>
    <div class="box stack" id="lessons"><div class="flex between"><span class="script">${lessons.length} lessons · ${lessons.reduce((n, l) => n + l.minutes, 0)} min</span><div class="actions">${button('regen', 'Regenerate', 'refresh-cw')}${button('add', 'Add lesson', 'plus')}</div></div>
    ${lessons
      .map(
        (l, i) => `<div class="row" data-index="${i}" draggable="true">${icon('grip-vertical')}<b>${i + 1}</b>
    <div class="topic"><strong>${esc(l.title)}</strong><small>${esc(l.goal)}</small><small>${l.minutes} min · ${l.result ? '✓ Done' : l.session ? 'In progress' : 'Not started'}</small></div>
    <div class="actions">${['arrow-up', 'arrow-down', 'pencil', 'trash-2'].map((name, j) => '<button class="plain" aria-label="' + ['Move up', 'Move down', 'Edit lesson', 'Delete lesson'][j] + '" ' + ((!j && !i) || (j === 1 && i === lessons.length - 1) ? 'disabled' : '') + '>' + icon(name) + '</button>').join('')}<button>${l.result ? 'Review' : l.session ? 'Resume' : 'Start'}</button></div></div>`,
      )
      .join('')}</div></section>
    <aside class="box dots stack"><span class="script">${target ? 'Ready when you are!' : lessons.length ? 'Course complete!' : 'Add your first lesson'}</span>${progress(c)}
    ${target ? button('continue', done(c) || target.session ? 'Continue · Lesson ' + (lessons.indexOf(target) + 1) : 'Start course', 'play', 'primary') + '<p>' + esc(target.title) + '</p>' : ''}
    <small>Drag lessons or use the arrows to change their order.</small></aside></div>`,
    home,
  );
  if (editing) scrollTo(0, oldScroll);
  if (target) $('continue').onclick = () => enter(c, target);
  $('rename').onclick = () => rename(c, plan);
  $('regen').onclick = async () => {
    if (await confirmReplace()) upload(c, true);
  };
  $('addfile').onclick = () => upload(c);
  const update = async () => {
    await save(c);
    plan(c);
  };
  async function edit(l) {
    const result = await promptCard(l ? 'Edit lesson' : 'Add lesson', '', [
      ['Lesson title', l?.title || ''],
      ['Goal (optional)', l?.goal || '', 'text', true],
    ]);
    if (!result) return;
    const [title, goal] = result;
    if (l) Object.assign(l, { title, goal });
    else lessons.push({ title, goal, from: 1, to: sections(c.sources).length, minutes: 5 });
    await update();
  }
  $('add').onclick = () => edit();
  function move(i, j) {
    if (j < 0 || j >= lessons.length || i === j) return;
    lessons.splice(j, 0, lessons.splice(i, 1)[0]);
    update();
  }
  let dragging;
  root.querySelectorAll('.row').forEach((row, i) => {
    const l = lessons[i];
    row.ondragstart = () => (dragging = i);
    row.ondragover = (e) => e.preventDefault();
    row.ondrop = (e) => {
      e.preventDefault();
      if (Number.isInteger(dragging)) move(dragging, i);
    };
    const [up, down, change, del, start] = row.querySelectorAll('button');
    up.onclick = () => move(i, i - 1);
    down.onclick = () => move(i, i + 1);
    change.onclick = () => edit(l);
    del.onclick = async () => {
      if (await promptCard('Remove this lesson?', l.title, [], 'Remove')) {
        lessons.splice(i, 1);
        update();
      }
    };
    start.onclick = () => enter(c, l);
  });
}
export { page, next };
