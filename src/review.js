import { $, icon, escapeHtml as esc } from './ui.js';
import { page, progress, next } from './library.js';
import { Whiteboard } from './whiteboard.js';
import { restore } from './lesson.js';

function preview(host, step) {
  if (step.display !== 'voice' && step.display !== 'code') return new Whiteboard(host);
  const content = document.createElement(step.display === 'code' ? 'pre' : 'p');
  content.textContent = step.display === 'code' ? step.code : step.say;
  host.className = 'preview text-preview';
  host.appendChild(content);
  return null;
}

export function showReview(course, lesson, enter, back) {
  const { session, result } = lesson;
  const target = course && next(course);
  page(
    `<section class="finished-lesson"><div class="box overview"><img src="/ada.svg" class="portrait" alt="Ada"><div><span class="script">Lesson complete!</span><h1>${esc(lesson.title || session.title || session.topic)}</h1><p>${esc(lesson.goal || session.steps.map((s) => s.title).join(' · '))}</p></div>
    ${course ? progress(course) : ''}</div>
    <div class="actions"><button class="primary" id="next">${target ? 'Next lesson · ' + esc(target.title) : course ? 'Back to plan' : 'New quick lesson'}</button>
    <button id="review">Review lesson</button>${target ? '<button id="return">Back to plan</button>' : ''}</div>
    <section class="box stack check-result"><strong>Check question</strong><h3>${esc(result.question)}</h3>
    <p>You said “${esc(result.answer)}” · ${result.correct ? 'Correct' : 'Worth revisiting'}</p><p>Ada — ${esc(result.feedback)}</p></section>
    <section class="box playback"><h2>Review lesson</h2>
    <div class="grid">${session.steps.map((s, i) => '<button class="review-card stack"><div class="dots preview"></div><b>' + icon('play') + ' ' + (i + 1) + '. ' + esc(s.title) + '</b></button>').join('')}</div></section></section>`,
    back,
  );
  if (course) $('back').lastChild.textContent = 'Back to plan';
  $('next').onclick = () => (target ? enter(course, target) : course ? back() : enter());
  if ($('return')) $('return').onclick = back;
  $('review').onclick = () => replay(0);
  const previous = (i) => session.steps.slice(0, i).flatMap((s) => s.ops);
  document.querySelectorAll('.review-card').forEach((card, i) => {
    const board = preview(card.firstChild, session.steps[i]);
    if (board) restore(board, previous(i + 1));
    card.onclick = () => replay(i);
  });
  function replay(i) {
    const dialog = $('modal');
    const item = session.steps[i];
    dialog.className = 'replay';
    dialog.innerHTML =
      '<h2>' +
      esc(item.title) +
      '</h2><div class="preview dots"></div><p>' +
      esc(item.caption || item.say) +
      '</p><div class="actions"><button id="again">Replay</button><button id="forward">Next step</button><button class="primary" id="close">Close</button></div>';
    if (!dialog.open) dialog.showModal();
    const board = preview(dialog.querySelector('.preview'), item);
    $('again').hidden = !board;
    if (board) board.speed = 1.5;
    let version = 0;
    async function play() {
      const run = ++version;
      await restore(board, previous(i));
      if (version === run) await board.playOps(item.ops);
    }
    $('again').onclick = play;
    $('forward').disabled = i === session.steps.length - 1;
    $('forward').onclick = () => {
      version++;
      board?.clear();
      replay(i + 1);
    };
    $('close').onclick = () => dialog.close();
    dialog.onclose = () => {
      version++;
      board?.clear();
      dialog.className = '';
      dialog.replaceChildren();
    };
    if (board) play();
  }
}
