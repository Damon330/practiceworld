import { $, icon, icons, escapeHtml as esc, showError, promptCard, api } from './ui.js';
import { readFiles, sample, sections } from './material.js';
import { list, save, remove } from './storage.js';

const root = $('pages');

const logo =
  '<svg viewBox="0 0 36 36" fill="none" stroke="#17191e" stroke-width="2.4" stroke-linecap="round"><rect x="2" y="4" width="32" height="24" rx="5"/><path d="M12 32h12"/><path stroke="#326bff" d="m9 21 5-5 5 2 7-7"/><circle cx="27" cy="10" r="2.5" fill="#ff7e38" stroke="none"/></svg>';
const covers = [
  '<path stroke="#326bff" d="M56 90V60m30 30V34m30 56V70m30 20V45"/><path d="M186 60h42l-11-10m11 10-11 10"/>',
  '<ellipse cx="140" cy="62" rx="51" ry="36" stroke="#10bf90"/><circle cx="131" cy="58" r="12"/>',
  '<path stroke="#ff7d39" d="m30 100 60-30 50 14 60-52 50 11"/><path d="M30 100H250"/>',
].map(
  (path) =>
    '<svg viewBox="0 0 280 130" fill="none" stroke="#17191e" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">' +
    path +
    '</svg>',
);
const button = (id, label, symbol, cls = '') =>
  '<button class="' + cls + '" id="' + id + '">' + (symbol ? icon(symbol) : '') + label + '</button>';
function page(content, back) {
  $('app').hidden = true;
  root.hidden = false;
  root.innerHTML =
    '<header class="site">' +
    (back
      ? button('back', 'My courses', 'arrow-left', 'plain')
      : '<button class="brand plain" id="back">' + logo + 'Avatar Tutor</button>') +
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
  button('quick', 'Quick lesson', 'zap') +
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
      <h1>Give me your course. I’ll teach it on a <span>whiteboard</span>.</h1>
      <p>Upload your notes or slides. I’ll split them into lessons, then talk you through each one while I draw — and you can interrupt me any time.</p>
      ${actions}<small>PDF, Word, text or PowerPoint · no account needed · saved in this browser</small></div>
      <div class="demo dots" role="img" aria-label="Ada turns your file into lessons">
        <img src="/study.svg" alt=""><b>your file</b><b>Ada plans</b><b>lessons</b>
        <img class="portrait" src="/ada.svg" alt="Ada">
      </div></section>
      <section class="grid">${[
        ['Upload your course', 'Drop in a PDF, Word doc, text file or slides.'],
        ['Check the plan', 'Rename, reorder or add lessons before you start.'],
        ['Learn at the whiteboard', 'Ada draws and explains, step by step. Ask her anything.'],
      ]
        .map(
          ([title, text], i) =>
            '<article class="box guide"><span class="script">' +
            (i + 1) +
            '</span>' +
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
      <article class="box course stack"><div class="cover dots"><small>${esc(c.sources[0].name.split('.').pop().toUpperCase())}</small>${covers[i % 3]}</div>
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
        (
          l,
          i,
        ) => `<div class="row ${l.result ? 'finished' : l.session ? 'current' : ''}" data-index="${i}" draggable="true">${icon('grip-vertical')}<b>${i + 1}</b>
    <div class="topic"><strong>${esc(l.title)}</strong><small>${esc(l.goal)}</small></div><small>${l.minutes} min</small><small class="state">${l.result ? '✓ Done' : l.session ? 'In progress' : 'Not started'}</small>
    <div class="actions">${['arrow-up', 'arrow-down', 'pencil', 'trash-2'].map((name, j) => '<button class="plain" aria-label="' + ['Move up', 'Move down', 'Edit lesson', 'Delete lesson'][j] + '" ' + ((!j && !i) || (j === 1 && i === lessons.length - 1) ? 'disabled' : '') + '>' + icon(name) + '</button>').join('')}<button>${l.result ? 'Review' : l.session ? 'Resume' : 'Start'}</button></div></div>`,
      )
      .join('')}</div></section>
    <aside class="box dots stack"><div class="flex"><img class="portrait" src="/ada.svg" alt="Ada"><span class="script">${target ? 'Ready when you are!' : lessons.length ? 'Course complete!' : 'Add your first lesson'}</span></div>${progress(c)}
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
