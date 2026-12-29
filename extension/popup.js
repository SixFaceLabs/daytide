import { DEFAULT_SETTINGS, MIN, PRESETS, dayKey, greeting, items, sceneHour, tomorrowStart } from './core.js';
import { ICONS } from './icons.js';
import { h, icon, morph, tile } from './dom.js';
import { NOTE_MAX, loadNotes, newNote, nextColor, patchNote, popOut, removeNote, restoreNote } from './notes.js';
import { createScene } from './scene.js';

const app = document.getElementById('app');
const toastBox = document.getElementById('toast');
const APP_NAME = chrome.runtime.getManifest().short_name;
// Firefox notifications have no buttons, sound switch or "stay" option.
const FIREFOX = location.protocol === 'moz-extension:';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CATEGORIES = { health: 'Health', movement: 'Movement', food: 'Food', work: 'Work', home: 'Home', mind: 'Mind' };
const EASE = 'cubic-bezier(.16, 1, .3, 1)';
const SPRING = 'linear(0, .009, .035 2.1%, .141, .281 6.7%, .723 12.9%, .938 16.7%, 1.017, 1.077, 1.121, 1.149 24.3%, 1.159, 1.163, 1.161, 1.154 29.9%, 1.129 32.8%, 1.051 39.6%, 1.017 43.1%, .991, .977 51%, .974 53.8%, .975 57.1%, .997 69.8%, 1.003 76.9%, 1)';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const TABS = { list: ['Reminders', 'bell'], tasks: ['Tasks', 'list-todo'], notes: ['Notes', 'sticky-note'] };

let state;
let notesList = [];
let view = { name: 'list' };
let scene;

// ---------- talking to the background worker ----------

/** Returns null when it worked, otherwise { error, field }. */
async function send(msg) {
  let reply;
  try {
    reply = await chrome.runtime.sendMessage(msg);
  } catch {
    reply = { error: 'That did not go through. Please try again.' };
  }
  if (reply.error) return reply;
  setState(reply.state);
  return null;
}

/** Send, and say so if it failed. True when it worked. */
async function run(msg) {
  const problem = await send(msg);
  if (problem) toast(problem.error);
  return !problem;
}

function setState(next) {
  state = next;
  const { theme } = state.settings;
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

// ---------- moving between views ----------

const VIEWS = { list, tasks, notes, add, edit, task, settings };
const TAB_NAMES = Object.keys(TABS);

function go(to) {
  const [from, dest] = [TAB_NAMES.indexOf(view.name), TAB_NAMES.indexOf(to.name)];
  const forward = dest < 0 ? !(view.name === 'edit' && to.name === 'add') : from >= 0 && dest >= from;
  const betweenTabs = from >= 0 && dest >= 0 && app.firstChild;
  view = to;
  toastBox.replaceChildren();
  // Between tabs the pool and tab bar stay, so they can glide to their new shape.
  if (betweenTabs) morph(app.firstChild, VIEWS[view.name]());
  else app.replaceChildren(VIEWS[view.name]());
  if (!calm.matches) {
    if (!betweenTabs) {
      app.firstChild.animate(
        [{ opacity: 0.4, transform: `translateX(${forward ? 28 : -28}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 260, easing: EASE },
      );
    }
    // Cards arrive one after another; only the ones that can be seen.
    [...app.querySelectorAll('.list > li, .notes > li')].slice(0, 7).forEach((el, i) => el.animate(
      [{ opacity: 0.2, transform: `translate(${betweenTabs ? (forward ? 26 : -26) : 0}px, 16px) scale(.97)` }, { opacity: 1, transform: 'none' }],
      { duration: 420, delay: i * 35, easing: EASE, fill: 'backwards' },
    ));
  }
  updateScene();
  app.querySelector('[data-focus]')?.focus({ preventScroll: true });
}

/** Keep the canvas scene in step with what the pool says. */
function updateScene() {
  const canvas = document.getElementById('scene');
  if (!canvas) return;
  if (scene?.canvas !== canvas) scene = createScene(canvas, calm.matches);
  const { level, mood } = canvas.closest('.pool').dataset;
  const hour = sceneHour(state.settings, Date.now());
  scene.set({ level: Number(level), mood, hour });
  // Warm or cool the page itself to match.
  document.documentElement.dataset.sky = hour < 4.8 || hour >= 20 ? 'night' : hour < 7.5 ? 'dawn' : hour < 17.3 ? 'day' : 'dusk';
}

/** Update the current view in place: rows slide, removed ones fly off, digits roll. */
function refresh() {
  const rows = () => [...app.querySelectorAll('.list > li[id], .notes > li[id]')];
  const before = new Map(calm.matches ? [] : rows().map((el) => [el.id, { el, box: el.getBoundingClientRect() }]));
  const digits = [...app.querySelectorAll('.digit')].map((el) => el.textContent);
  morph(app.firstChild, VIEWS[view.name]());
  updateScene();
  if (calm.matches || !TABS[view.name]) return;

  app.querySelectorAll('.digit').forEach((el, i) => {
    if (digits.length && el.textContent !== digits[i]) {
      el.animate([{ transform: 'translateY(55%)', filter: 'blur(5px)', opacity: 0 }, { transform: 'none', filter: 'none', opacity: 1 }], { duration: 480, easing: EASE });
    }
  });
  for (const el of rows()) {
    const was = before.get(el.id);
    before.delete(el.id);
    const box = el.getBoundingClientRect();
    if (!was) {
      el.animate([{ transform: 'scale(.86)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 620, easing: SPRING });
    } else if (Math.abs(was.box.y - box.y) > 1 || Math.abs(was.box.x - box.x) > 1) {
      el.animate([{ transform: `translate(${was.box.x - box.x}px, ${was.box.y - box.y}px)` }, { transform: 'none' }], { duration: 620, easing: SPRING });
    }
  }
  for (const { el, box } of before.values()) flyOff(el, box);
}

/** Send a copy of a removed row or note away. */
function flyOff(el, box) {
  const list = h(el.parentNode?.nodeName ?? 'UL', { className: `ghost ${el.classList.contains('note') ? 'notes' : 'list'}`, 'aria-hidden': 'true', inert: true });
  list.style.cssText = `left: ${box.x}px; top: ${box.y}px; width: ${box.width}px; height: ${box.height}px`;
  const copy = el.cloneNode(true);
  for (const x of [copy, ...copy.querySelectorAll('[id]')]) x.removeAttribute('id');
  list.append(copy);
  document.body.append(list);
  const note = el.classList.contains('note');
  list.animate(
    [{ transform: 'none', opacity: 1 }, { transform: note ? 'translateY(70px) rotate(14deg) scale(.5)' : 'translateX(70px) scale(.94)', opacity: 0, filter: 'blur(3px)' }],
    { duration: note ? 420 : 300, easing: 'cubic-bezier(.4, 0, .8, .4)', fill: 'forwards' },
  ).finished.then(() => list.remove(), () => {});
}

/** Grow the edit screen's icon out of the one that was tapped. */
function carryIcon(from) {
  const to = document.querySelector('#icon-button .tile');
  if (!from || !to || calm.matches) return;
  const box = to.getBoundingClientRect();
  to.animate(
    [{ transform: `translate(${from.x - box.x}px, ${from.y - box.y}px) scale(${from.width / box.width})` }, { transform: 'none' }],
    { duration: 620, easing: SPRING },
  );
}

let toastTimer;
/** `undo` is the action (see `actions`) that the Undo button runs. */
function toast(text, undo) {
  clearTimeout(toastTimer);
  toastBox.replaceChildren(h('span', {}, text), ...(undo ? [h('button', { act: undo }, 'Undo')] : []));
  toastBox.classList.toggle('timed', Boolean(undo));
  toastTimer = setTimeout(() => toastBox.replaceChildren(), undo ? 6000 : 3500);
}

/** A little ring of sparks around something that was just completed. */
function burst(el) {
  if (!el || calm.matches) return;
  const box = el.getBoundingClientRect();
  const color = getComputedStyle(el).getPropertyValue('--tone') || 'var(--accent)';
  for (let i = 0; i < 12; i++) {
    const spark = h('i', { className: 'spark' });
    spark.style.cssText = `left: ${box.x + box.width / 2}px; top: ${box.y + box.height / 2}px; background: ${i % 3 ? color : 'var(--sun)'}`;
    document.body.append(spark);
    const turn = `rotate(${i * 30}deg)`;
    const far = 24 + (i % 3) * 9;
    spark.animate(
      [{ transform: `${turn} translateX(8px)` }, { transform: `${turn} translateX(${far}px) scaleX(.3)`, opacity: 0 }],
      { duration: 520 + (i % 3) * 80, easing: EASE, fill: 'both' },
    ).finished.then(() => spark.remove(), () => {});
  }
}

// ---------- wording ----------

const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function duration(ms) {
  const m = Math.max(1, Math.ceil(ms / MIN));
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

/** "in 24 min", "at 5:30 PM", "tomorrow at 9:00 AM", "Mon, Jan 5 at 9:00 AM" */
function when(ms, now) {
  const day = dayKey(ms);
  if (day === dayKey(now)) return ms - now < 60 * MIN ? `in ${duration(ms - now)}` : `at ${clock(ms)}`;
  const d = new Date(now);
  const tomorrow = dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime());
  if (day === tomorrow) return `tomorrow at ${clock(ms)}`;
  return `${new Date(ms).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} at ${clock(ms)}`;
}

function rhythm(r) {
  if (r.type === 'once') return 'Once';
  const days = r.days ?? [0, 1, 2, 3, 4, 5, 6];
  const on = days.length === 7 ? '' : days.join() === '1,2,3,4,5' ? 'weekdays' : days.map((d) => DAYS[d]).join(', ');
  if (r.type === 'interval') return `Every ${duration(r.every * MIN)}${on && `, ${on}`}`;
  const [hour, minute] = r.time.split(':');
  return `${on ? on[0].toUpperCase() + on.slice(1) : 'Daily'} at ${clock(new Date(2026, 0, 1, hour, minute))}`;
}

const nextOf = (r) => state.next[r.id] && Math.max(state.next[r.id], state.pausedUntil);

/** How far along the wait for `r` is, 0 to 1. */
function progress(r, now) {
  if (state.waiting[r.id]) return 1;
  if (!nextOf(r)) return 0;
  const span = r.type === 'interval' ? r.every * MIN : 12 * 60 * MIN;
  return Math.min(1, Math.max(0, 1 - (nextOf(r) - now) / span));
}

// ---------- list ----------

function hello(now) {
  const { hello: words, line } = greeting(state, now);
  const { name, nameHint } = state.settings;
  return h('button', { className: 'hello', id: 'hello', title: name ? 'Change your name' : 'Add your name', act: { do: 'askName' } },
    h('span', { className: 'hi' }, words),
    h('span', { className: 'line' }, !name && nameHint ? 'Tap here to add your name.' : line));
}

/** The pool fills as the next reminder approaches, and is full when one is due. */
function pool(now, slim) {
  const all = items(state);
  const due = all.filter((r) => state.waiting[r.id]).sort((a, b) => state.waiting[a.id] - state.waiting[b.id]);
  const next = all.filter((r) => state.next[r.id]).sort((a, b) => nextOf(a) - nextOf(b))[0];
  const paused = state.pausedUntil > now;
  let level = 0.14;
  let body;

  if (due.length) {
    const [r] = due;
    level = 0.66;
    body = [
      h('p', { className: 'big words' }, r.name),
      h('p', { className: 'what' }, r.message || `Due since ${clock(state.waiting[r.id])}`),
      h('div', { className: 'acts' },
        h('button', { className: 'main', act: { do: 'done', id: r.id } }, icon('check'), 'Done'),
        h('button', { className: 'soft', act: { do: 'snooze', id: r.id } }, `Snooze ${state.settings.snooze} min`)),
    ];
  } else if (paused) {
    body = [
      h('p', { className: 'big words' }, 'Paused'),
      h('p', { className: 'what' }, `Reminders are back ${when(state.pausedUntil, now)}`),
      h('div', { className: 'acts' }, h('button', { className: 'main', act: { do: 'resume' } }, icon('play'), 'Resume now')),
    ];
  } else if (next) {
    const left = Math.max(0, nextOf(next) - now);
    level = 0.16 + 0.36 * progress(next, now);
    const far = left > 12 * 60 * MIN;
    const text = far ? clock(nextOf(next)) : left < MIN ? `${Math.ceil(left / 1000)} sec` : duration(left);
    const tomorrow = far && dayKey(nextOf(next)) !== dayKey(now);
    body = [
      h('p', { className: 'big' }, h('span', { className: 'hidden' }, text),
        [...text].map((c) => h('span', { className: 'digit', 'aria-hidden': 'true' }, c))),
      h('p', { className: 'what' }, far ? `${next.name}${tomorrow ? `, ${when(nextOf(next), now).split(' at ')[0]}` : ''}` : `Next up: ${next.name}`),
    ];
  } else {
    body = [
      h('p', { className: 'big words' }, 'All quiet'),
      h('p', { className: 'what' }, 'Nothing is coming up. Turn on a reminder or add a new one.'),
    ];
  }

  const mood = due.length ? 'due' : paused ? 'paused' : 'normal';
  return h('section', { className: `pool${slim ? ' slim' : ''} is-${mood}`, id: 'pool', 'data-level': level.toFixed(3), 'data-mood': mood, 'aria-label': 'Up next' },
    h('canvas', { id: 'scene', 'data-keep': '', 'aria-hidden': 'true' }),
    h('div', { className: 'top' },
      h('span', { className: 'brand' }, h('img', { src: 'icons/48.png', alt: '' }), APP_NAME),
      h('button', { className: `bare push${paused || !next ? ' away' : ''}`, id: 'pause-button', popovertarget: 'pause-menu', 'aria-label': 'Pause reminders', title: 'Pause reminders' }, icon('pause')),
      h('button', { className: 'bare', act: { do: 'go', to: 'settings' }, 'aria-label': 'Settings', title: 'Settings' }, icon('settings'))),
    !slim && !due.length && !paused && state.settings.greet ? hello(now) : null,
    h('div', { className: 'now', id: 'now' }, body));
}

/** The frame shared by the three tabs: pool on top, content, tab bar below. */
function tab(name, now, ...content) {
  const counts = { tasks: state.tasks.filter((t) => !t.done).length };
  return h('div', { className: 'view' },
    pool(now, name !== 'list'),
    h('div', { id: 'pause-menu', popover: 'auto' },
      [['30 minutes', 30], ['1 hour', 60], ['2 hours', 120], ['Until tomorrow', 0]].map(([text, min]) =>
        h('button', { act: { do: 'pause', min } }, text))),
    h('div', { className: 'scroll', id: `scroll-${name}` }, content),
    h('nav', { className: 'tabs', id: 'tabs', style: `--at: ${TAB_NAMES.indexOf(name)}` }, Object.entries(TABS).map(([key, [label, glyph]]) =>
      h('button', { id: `tab-${key}`, 'aria-current': key === name ? 'page' : null, act: { do: 'go', to: key } },
        icon(glyph), h('span', {}, label, counts[key] ? h('b', { className: 'pill' }, counts[key]) : null)))));
}

function list() {
  const now = Date.now();
  const today = state.log.day === dayKey(now) ? state.log.counts : {};
  const total = Object.values(today).reduce((a, b) => a + b, 0);
  const order = (r) => (state.waiting[r.id] ? 0 : r.enabled ? 1 : 2);
  const rows = [...state.reminders].sort((a, b) => order(a) - order(b));

  return tab('list', now,
    h('div', { className: 'heading' },
      h('h2', {}, 'Reminders'),
      total ? h('span', { className: 'sub' }, `${total} done today`) : null,
      h('button', { className: 'main push', id: 'add', act: { do: 'go', to: 'add' } }, icon('plus'), 'Add')),
    rows.length
      ? h('ul', { className: 'list' }, rows.map((r) => row(r, now, today[r.id] ?? 0)))
      : h('p', { className: 'empty' }, 'No reminders yet. Pick a few ready-made ones, or write your own.'));
}

function row(r, now, count) {
  const due = state.waiting[r.id];
  const next = nextOf(r);
  const text = due ? `Due since ${clock(due)}`
    : !r.enabled ? `Off · ${rhythm(r)}`
    : r.type === 'interval' && next ? `${rhythm(r)} · ${when(next, now)}`
    : next ? when(next, now).replace(/^./, (c) => c.toUpperCase()) : rhythm(r);
  return h('li', { id: `r-${r.id}`, className: `t-${ICONS[r.icon].tone}${due ? ' is-due' : r.enabled ? '' : ' off'}` },
    h('div', { className: 'row' },
      h('button', { className: 'open', title: 'Edit', act: { do: 'edit', id: r.id } },
        h('span', { className: 'ring', style: `--p: ${(r.enabled ? progress(r, now) : 0).toFixed(3)}` }, tile(r.icon)),
        h('span', { className: 'text' }, h('span', { className: 'name' }, r.name), h('span', { className: 'sub' }, text))),
      due
        ? h('button', { className: 'soft', id: `done-${r.id}`, act: { do: 'done', id: r.id }, 'aria-label': `${r.name}: done` }, 'Done')
        : h('input', { type: 'checkbox', className: 'switch', role: 'switch', id: `on-${r.id}`, 'data-toggle': r.id, checked: r.enabled, 'aria-label': `${r.name} on` })),
    r.goal ? h('div', { className: 'goal' },
      h('div', { className: 'glasses', 'aria-hidden': 'true' },
        Array.from({ length: r.goal }, (_, i) => h('i', { className: i < count ? 'full' : '' }))),
      h('span', { className: 'count' }, `${count} of ${r.goal}`),
      h('button', { className: 'soft step', 'aria-label': `Remove one from ${r.name}`, act: { do: 'undo', id: r.id } }, icon('minus')),
      h('button', { className: 'soft step', 'aria-label': `Add one to ${r.name}`, act: { do: 'done', id: r.id } }, icon('plus'))) : null);
}

// ---------- tasks ----------

function tasks() {
  const now = Date.now();
  const open = state.tasks.filter((t) => !t.done);
  const done = state.tasks.filter((t) => t.done).sort((a, b) => b.done - a.done);
  return tab('tasks', now,
    h('form', { id: 'task-form', className: 'quick', novalidate: '' },
      h('div', { className: 'field' },
        h('div', { className: 'quick-row' },
          h('input', { name: 'text', id: 'task-text', maxlength: 200, placeholder: 'Add a task', 'aria-label': 'Add a task', autocomplete: 'off', 'data-focus': '' }),
          h('button', { type: 'button', className: 'soft bare', id: 'task-remind', 'aria-label': 'Add a reminder time', title: 'Add a reminder time', 'aria-expanded': String(Boolean(view.remind)), act: { do: 'remind' } }, icon('alarm-clock')),
          h('button', { className: 'main bare', 'aria-label': 'Add task' }, icon('plus')))),
      view.remind ? h('label', { className: 'field', id: 'task-when' }, h('span', {}, 'Remind me at'),
        h('input', { type: 'datetime-local', name: 'at', value: localInput(view.remind) })) : null),
    open.length
      ? h('ul', { className: 'list', id: 'open-tasks' }, open.map((t) => taskRow(t, now)))
      : h('p', { className: 'empty', id: 'no-tasks' }, done.length ? 'All done. Enjoy the calm.' : 'Nothing to do yet. Type a task above and press Enter.'),
    done.length ? h('div', { className: 'heading done-head', id: 'done-head' },
      h('button', { className: 'bare', 'aria-expanded': String(Boolean(view.showDone)), act: { do: 'showDone' } }, icon('chevron-down'), `Done (${done.length})`),
      h('button', { className: 'bare push', act: { do: 'clearDone' } }, 'Clear')) : null,
    done.length && view.showDone ? h('ul', { className: 'list', id: 'done-tasks' }, done.map((t) => taskRow(t, now))) : null);
}

function taskRow(t, now) {
  const next = nextOf(t);
  const text = t.done ? null
    : state.waiting[t.id] ? `Due since ${clock(state.waiting[t.id])}`
    : next ? when(next, now).replace(/^./, (c) => c.toUpperCase()) : null;
  return h('li', { id: `t-${t.id}`, className: t.done ? 'is-done' : state.waiting[t.id] ? 'is-due' : '' },
    h('div', { className: 'row' },
      h('input', { type: 'checkbox', className: 'tick', id: `tick-${t.id}`, 'data-tick': t.id, checked: Boolean(t.done), 'aria-label': `${t.text} done` }),
      h('button', { className: 'open', title: 'Edit', act: { do: 'editTask', id: t.id } },
        h('span', { className: 'text' },
          h('span', { className: 'name' }, h('span', { className: 'strike' }, t.text)),
          text ? h('span', { className: 'sub' }, text) : null))));
}

function task() {
  const t = view.task;
  return h('div', { className: 'view' },
    head('Edit task', 'tasks'),
    h('form', { className: 'scroll', id: 'task-edit', novalidate: '' },
      field('Task', h('input', { name: 'text', value: t.text, maxlength: 200, 'data-focus': '' })),
      field('Remind me at', h('input', { name: 'at', type: 'datetime-local', value: t.at ? localInput(t.at) : '' }), 'Optional. Leave it empty for no reminder.'),
      h('button', { type: 'button', className: 'soft danger', act: { do: 'removeTask', id: t.id } }, icon('trash-2'), 'Delete task')),
    h('div', { className: 'foot' }, h('button', { className: 'main wide', form: 'task-edit' }, 'Save changes')));
}

// ---------- notes ----------

function notes() {
  return tab('notes', Date.now(),
    h('div', { className: 'heading' },
      h('h2', {}, 'Notes'),
      h('button', { className: 'main push', id: 'new-note', act: { do: 'newNote' } }, icon('plus'), 'New note')),
    notesList.length
      ? h('ul', { className: 'notes', id: 'notes' }, notesList.map((n) => h('li', { id: `n-${n.id}`, className: 'note', 'data-color': n.color },
        h('textarea', { id: `text-${n.id}`, 'data-note': n.id, 'data-keep': '', maxlength: NOTE_MAX, placeholder: 'Write something', 'aria-label': 'Note' }, n.text),
        h('div', { className: 'note-acts' },
          h('button', { className: 'bare', 'aria-label': 'Change colour', title: 'Change colour', act: { do: 'colorNote', id: n.id } }, icon('palette')),
          h('button', { className: 'bare', 'aria-label': 'Open in its own window', title: 'Open in its own window', act: { do: 'popOut', id: n.id } }, icon('picture-in-picture-2')),
          h('button', { className: 'bare push', 'aria-label': 'Delete note', title: 'Delete note', act: { do: 'removeNote', id: n.id } }, icon('trash-2'))))))
      : h('p', { className: 'empty', id: 'no-notes' }, 'Jot down a number, an idea or a shopping list. Notes save as you type.'));
}

/** Take in notes from storage without disturbing the one being typed in. */
function setNotes(next) {
  const changed = next.length !== notesList.length || next.some((n, i) => n.id !== notesList[i].id || n.color !== notesList[i].color);
  notesList = next;
  if (view.name !== 'notes') return;
  if (changed) refresh();
  for (const n of next) {
    const box = document.getElementById(`text-${n.id}`);
    if (box && box !== document.activeElement && box.value !== n.text) box.value = n.text;
  }
}

// ---------- add ----------

const head = (title, back = 'list') => h('div', { className: 'head' },
  h('button', { className: 'bare', 'aria-label': 'Back', title: 'Back', act: { do: 'go', to: back } }, icon('arrow-left')),
  h('h1', {}, title));

function add() {
  const { category = '', query = '' } = view;
  const have = new Set(state.reminders.map((r) => r.name));
  const words = query.trim().toLowerCase();
  const found = PRESETS.map((p, i) => ({ ...p, i, tone: ICONS[p.icon].tone })).filter((p) =>
    words ? `${p.name} ${p.message} ${CATEGORIES[p.tone]}`.toLowerCase().includes(words) : !category || p.tone === category);

  const groups = Object.keys(CATEGORIES).map((c) => [c, found.filter((p) => p.tone === c)]).filter(([, l]) => l.length);
  return h('div', { className: 'view' },
    head('Add reminder'),
    h('div', { className: 'search' }, icon('search'),
      h('input', { type: 'search', id: 'search', placeholder: 'Search ready-made reminders', 'aria-label': 'Search ready-made reminders', 'data-focus': '' })),
    h('div', { className: 'chips' }, [['', 'All'], ...Object.entries(CATEGORIES)].map(([c, label]) =>
      h('button', { 'aria-pressed': String(!words && c === category), act: { do: 'category', category: c } }, label))),
    h('div', { className: 'scroll' },
      groups.length ? groups.map(([c, items]) => [
        h('h2', {}, CATEGORIES[c]),
        h('ul', { className: 'list' }, items.map((p) => h('li', { id: `p-${p.i}` },
          h('div', { className: 'row' },
            h('button', { className: 'open', title: 'Customise', act: { do: 'preset', i: p.i } },
              tile(p.icon),
              h('span', { className: 'text' }, h('span', { className: 'name' }, p.name), h('span', { className: 'sub' }, rhythm(p)))),
            have.has(p.name)
              ? h('span', { className: 'added' }, icon('check'), 'Added')
              : h('button', { className: 'soft step', 'aria-label': `Add ${p.name}`, act: { do: 'quick', i: p.i } }, icon('plus')))))),
      ]) : h('p', { className: 'empty' }, `Nothing ready-made matches “${query.trim()}”. You can create it yourself below.`)),
    h('div', { className: 'foot' },
      h('button', { className: 'main wide', act: { do: 'create' } }, 'Create your own')));
}

// ---------- edit ----------

const field = (label, input, hint) =>
  h('label', { className: 'field' }, h('span', {}, label), input, hint && h('small', { className: 'hint' }, hint));

const pick = (type, name, value, checked, text, label) => h('label', {},
  h('input', { type, name, value: String(value), checked, 'aria-label': label ?? text }), h('span', {}, text));

/** Value for <input type="datetime-local">, in local time. */
function localInput(ms) {
  const d = new Date(ms);
  return `${dayKey(ms)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function edit() {
  const r = view.reminder;
  const quick = [15, 20, 30, 45, 60, 90, 120];
  const form = h('form', { className: 'scroll', id: 'edit-form', novalidate: '' },
    h('div', { className: 'with-icon' },
      h('button', { type: 'button', className: 'icon-button', id: 'icon-button', 'aria-label': 'Change icon', title: 'Change icon', 'aria-expanded': 'false', 'aria-controls': 'icons', act: { do: 'icons' } }, tile(r.icon)),
      field('Name', h('input', { name: 'name', value: r.name ?? '', maxlength: 60, placeholder: 'Call the dentist', 'data-focus': '' }))),
    h('div', { className: 'icons', id: 'icons', role: 'radiogroup', 'aria-label': 'Icon', hidden: true },
      Object.entries(ICONS).map(([name, { label }]) => h('label', { title: label },
        h('input', { type: 'radio', name: 'icon', value: name, checked: name === r.icon, 'aria-label': label }), tile(name)))),
    field('Message', h('input', { name: 'message', value: r.message ?? '', maxlength: 160, placeholder: 'Shown in the notification' })),
    h('fieldset', {}, h('legend', {}, 'Remind me'), h('div', { className: 'picks' },
      pick('radio', 'type', 'interval', r.type === 'interval', 'Repeatedly'),
      pick('radio', 'type', 'daily', r.type === 'daily', 'At a time'),
      pick('radio', 'type', 'once', r.type === 'once', 'Once'))),
    h('div', { className: 'field', 'data-for': 'interval' },
      field('Minutes between reminders', h('input', { name: 'every', type: 'number', min: 1, max: 720, value: r.every ?? 30 })),
      h('div', { className: 'picks' }, quick.map((m) => pick('radio', 'quick', m, m === (r.every ?? 30), m, `${m} minutes`)))),
    h('div', { 'data-for': 'daily' }, field('Time', h('input', { name: 'time', type: 'time', value: r.time ?? '09:00' }))),
    h('div', { 'data-for': 'once' }, field('Date and time', h('input', { name: 'at', type: 'datetime-local', value: localInput(r.at ?? Date.now() + 60 * MIN) }))),
    h('fieldset', { 'data-for': 'interval daily' }, h('legend', {}, 'Days'), h('div', { className: 'picks' },
      DAYS.map((d, i) => pick('checkbox', 'days', i, (r.days ?? [0, 1, 2, 3, 4, 5, 6]).includes(i), d[0], d)))),
    h('div', { 'data-for': 'interval' }, field('Daily goal', h('input', { name: 'goal', type: 'number', min: 1, max: 20, value: r.goal || '', placeholder: 'No goal' }),
      'Counts each Done, and stops for the day once you reach it.')),
    r.id ? h('button', { type: 'button', className: 'soft danger', act: { do: 'remove', id: r.id } }, icon('x'), 'Delete reminder') : null);
  showFields(form);
  return h('div', { className: 'view' },
    head(r.id ? 'Edit reminder' : 'New reminder', r.id ? 'list' : 'add'),
    form,
    h('div', { className: 'foot' },
      h('button', { className: 'main wide', form: 'edit-form' }, r.id ? 'Save changes' : 'Add reminder')));
}

function showFields(form) {
  const type = form.elements.type.value;
  for (const el of form.querySelectorAll('[data-for]')) el.hidden = !el.dataset.for.split(' ').includes(type);
}

/** Point at the field that needs fixing, with the reason next to it. */
function showProblem(form, { error, field: name }) {
  clearProblem(form);
  const inputs = [...form.querySelectorAll(`[name="${name}"]`)];
  if (!inputs.length) return toast(error);
  const [input] = inputs;
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', 'problem');
  input.closest('.field, fieldset').append(h('p', { className: 'problem', id: 'problem', role: 'alert' }, error));
  input.focus();
  document.getElementById('problem').scrollIntoView({ block: 'nearest' });
}

function clearProblem(form) {
  form.querySelector('#problem')?.remove();
  const input = form.querySelector('[aria-invalid]');
  input?.removeAttribute('aria-invalid');
  input?.removeAttribute('aria-describedby');
}

// ---------- settings ----------

function settings() {
  const s = { ...DEFAULT_SETTINGS, ...state.settings };
  const toggle = (name, text) => h('label', { className: 'check' }, h('span', {}, text),
    h('input', { type: 'checkbox', className: 'switch', role: 'switch', name, checked: s[name] }));
  return h('div', { className: 'view' },
    head('Settings'),
    h('form', { className: 'scroll', id: 'settings-form', novalidate: '' },
      field('Your name', h('input', { name: 'name', value: s.name, maxlength: 30, autocomplete: 'off', placeholder: 'Optional, for your greeting', 'data-focus': view.focusName ? '' : null })),
      toggle('greet', 'Greet me'),
      h('fieldset', {}, h('legend', {}, 'Theme'), h('div', { className: 'picks' },
        pick('radio', 'theme', 'system', s.theme === 'system', 'Match system'),
        pick('radio', 'theme', 'light', s.theme === 'light', 'Light'),
        pick('radio', 'theme', 'dark', s.theme === 'dark', 'Dark'))),
      h('div', { className: 'field' },
        h('div', { className: 'halves' },
          field('Sunrise', h('input', { name: 'sunrise', type: 'time', value: s.sunrise })),
          field('Sunset', h('input', { name: 'sunset', type: 'time', value: s.sunset }))),
        h('small', { className: 'hint' }, 'Sets when the sun and moon appear in the scene.')),
      h('div', { className: 'field' },
        h('div', { className: 'halves' },
          field('Active from', h('input', { name: 'start', type: 'time', value: s.start })),
          field('Until', h('input', { name: 'end', type: 'time', value: s.end }))),
        h('small', { className: 'hint' }, 'Repeating reminders stay quiet outside these hours. Reminders set for an exact time always arrive.')),
      field('Snooze for (minutes)', h('input', { name: 'snooze', type: 'number', min: 1, max: 240, value: s.snooze })),
      h('div', { className: 'field' },
        toggle('asWindow', 'Show reminders in a small window'),
        h('small', { className: 'hint' }, 'For computers that block notifications. If another program covers it, look for the flashing taskbar button.')),
      s.asWindow ? toggle('sound', 'Play a sound') : FIREFOX
        ? h('small', { className: 'hint' }, 'Click a notification to mark it done. To snooze it, open DayTide.')
        : [toggle('sound', 'Play a sound'), toggle('stay', 'Keep notifications up until I answer')],
      h('div', { className: 'field' },
        h('button', { type: 'button', className: 'soft', act: { do: 'test' } }, icon('bell'), s.asWindow ? 'Open a test window' : 'Send a test notification'),
        view.tested && !s.asWindow && h('div', { className: 'help', id: 'test-help', role: 'status' },
          h('h2', {}, 'Test sent. Didn’t see it?'),
          h('p', {}, 'Your computer is probably hiding it. Turn off Do Not Disturb, and allow notifications for this browser in your system settings.'),
          h('p', {}, 'If your workplace has blocked them, use a small window instead.'),
          h('button', { type: 'button', className: 'main', act: { do: 'useWindow' } }, 'Use a small window'))),
      h('div', { className: 'about hint' },
        h('p', {}, `${APP_NAME} ${chrome.runtime.getManifest().version}`),
        h('p', {}, 'Your reminders, tasks and notes stay in this browser. Nothing is collected or sent anywhere.'))));
}

// ---------- actions ----------

const byId = (id) => items(state).find((r) => r.id === id);

const actions = {
  go: ({ to }) => go({ name: to }),
  edit({ id }, el) {
    const from = el.querySelector('.tile').getBoundingClientRect();
    go({ name: 'edit', reminder: byId(id) });
    carryIcon(from);
  },
  async askName() {
    if (state.settings.nameHint) await run({ type: 'settings', settings: { nameHint: false } });
    go({ name: 'settings', focusName: true });
  },
  create: () => go({ name: 'edit', reminder: { icon: 'bell', type: 'interval', every: 30, name: view.query?.trim() } }),
  preset({ i }, el) {
    const from = el.querySelector('.tile').getBoundingClientRect();
    go({ name: 'edit', reminder: PRESETS[i] });
    carryIcon(from);
  },
  category: ({ category }) => {
    view = { name: 'add', category };
    document.getElementById('search').value = '';
    refresh();
    app.querySelector('.scroll').scrollTop = 0;
  },
  async quick({ i }) {
    const reminder = { ...PRESETS[i], id: crypto.randomUUID() };
    if (!(await run({ type: 'save', reminder }))) return;
    refresh();
    toast(`${reminder.name} added`, { do: 'send', msg: { type: 'remove', id: reminder.id } });
  },
  async send({ msg }) {
    toastBox.replaceChildren();
    if (await run(msg)) refresh();
  },
  async done({ id }) {
    const item = byId(id);
    if (!item) return;
    const { name, goal, type } = item;
    if (!(await run({ type: 'done', id }))) return;
    refresh();
    burst(document.querySelector(goal ? `#r-${CSS.escape(id)} .glasses i:nth-child(${state.log.counts[id]})` : `#r-${CSS.escape(id)} .ring`));
    const reached = goal && state.log.counts[id] === goal;
    const allDone = item.task && !state.tasks.some((t) => !t.done);
    if (reached || allDone) scene?.celebrate();
    else scene?.splash();
    if (reached) toast(`${name}: goal reached for today`);
    else if (item.task) toast('Task done', { do: 'undo', id });
    else if (type !== 'interval') toast(`${name}: done`);
  },
  async undo({ id }) {
    if (byId(id)?.task) toastBox.replaceChildren();
    if (await run({ type: 'undo', id })) refresh();
  },
  async snooze({ id }) {
    if (!(await run({ type: 'snooze', id }))) return;
    refresh();
    toast(`Back in ${duration(state.settings.snooze * MIN)}`);
  },
  async pause({ min }) {
    document.getElementById('pause-menu').hidePopover();
    const now = Date.now();
    if (await run({ type: 'pause', until: min ? now + min * MIN : tomorrowStart(state, now) })) refresh();
  },
  async resume() {
    if (await run({ type: 'resume' })) refresh();
  },
  async remove({ id }) {
    const r = byId(id);
    if (!(await run({ type: 'remove', id }))) return;
    go({ name: 'list' });
    const gone = r.type === 'once' && r.at <= Date.now();
    toast(`${r.name} deleted`, gone ? undefined : { do: 'send', msg: { type: 'save', reminder: r } });
  },
  remind() {
    // Next full hour, at least half an hour away.
    view = { ...view, remind: view.remind ? 0 : Math.ceil((Date.now() + 30 * MIN) / (60 * MIN)) * 60 * MIN };
    refresh();
    app.querySelector(view.remind ? '#task-when input' : '#task-text').focus();
  },
  editTask: ({ id }) => go({ name: 'task', task: state.tasks.find((t) => t.id === id) }),
  async removeTask({ id }) {
    const t = state.tasks.find((x) => x.id === id);
    if (!(await run({ type: 'remove', id }))) return;
    go({ name: 'tasks' });
    toast('Task deleted', { do: 'send', msg: { type: 'saveTask', task: t, restore: true } });
  },
  showDone() {
    view = { ...view, showDone: !view.showDone };
    refresh();
  },
  async clearDone() {
    if (await run({ type: 'clearDone' })) refresh();
  },
  async newNote() {
    const id = await newNote();
    setNotes(await loadNotes());
    const box = document.getElementById(`text-${id}`);
    box.focus();
    if (!calm.matches) {
      box.parentNode.animate([{ transform: 'translateY(-14px) rotate(-5deg)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: EASE });
    }
  },
  async colorNote({ id }) {
    setNotes(await patchNote(id, { color: nextColor(notesList.find((n) => n.id === id).color) }));
  },
  popOut: ({ id }) => popOut(id),
  async removeNote({ id }) {
    const index = notesList.findIndex((n) => n.id === id);
    const note = notesList[index];
    setNotes(await removeNote(id));
    if (note.text.trim()) toast('Note deleted', { do: 'restoreNote', note, index });
  },
  async restoreNote({ note, index }) {
    toastBox.replaceChildren();
    setNotes(await restoreNote(note, index));
  },
  icons() {
    const grid = document.getElementById('icons');
    grid.hidden = !grid.hidden;
    document.getElementById('icon-button').setAttribute('aria-expanded', String(!grid.hidden));
  },
  async test() {
    if (!(await run({ type: 'test' }))) return;
    if (state.settings.asWindow) return;
    view = { ...view, tested: true };
    refresh();
    document.getElementById('test-help').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
  },
  async useWindow() {
    toastBox.replaceChildren();
    if (!(await run({ type: 'settings', settings: { asWindow: true } }))) return;
    refresh();
    await run({ type: 'test' });
  },
};

let busy = false; // so a double click cannot act twice
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || busy) return;
  const { do: name, ...args } = JSON.parse(el.dataset.act);
  busy = true;
  try {
    await actions[name](args, el);
  } finally {
    busy = false;
  }
});

app.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (e.target.id === 'task-form' || e.target.id === 'task-edit') return saveTask(e.target);
  if (e.target.id !== 'edit-form') return;
  const form = e.target;
  const f = new FormData(form);
  const { id } = view.reminder;
  const problem = await send({
    type: 'save',
    reminder: { ...Object.fromEntries(f), id, enabled: true, days: f.getAll('days').map(Number), at: new Date(f.get('at')).getTime() },
  });
  if (problem) return showProblem(form, problem);
  go({ name: 'list' });
  toast(id ? 'Changes saved' : `${f.get('name').trim()} added`);
});

async function saveTask(form) {
  const old = form.id === 'task-edit' ? view.task : undefined;
  const f = new FormData(form);
  let at = f.get('at') ? new Date(f.get('at')).getTime() : 0;
  if (old?.at && f.get('at') === localInput(old.at)) at = old.at; // untouched, so keep a past time
  const problem = await send({ type: 'saveTask', task: { ...old, text: f.get('text'), at } });
  if (problem) return showProblem(form, problem);
  if (old) {
    go({ name: 'tasks' });
    return toast('Changes saved');
  }
  form.reset();
  view = { ...view, remind: 0 };
  refresh();
  document.getElementById('task-text').focus();
}

app.addEventListener('input', (e) => {
  const { id, name, value, form, dataset } = e.target;
  if (dataset.note) {
    notesList = notesList.map((n) => (n.id === dataset.note ? { ...n, text: value } : n));
    patchNote(dataset.note, { text: value });
    return;
  }
  if (form?.id === 'task-form' || form?.id === 'task-edit') clearProblem(form);
  if (id === 'search') {
    view = { name: 'add', category: view.category, query: value };
    refresh();
    app.querySelector('.scroll').scrollTop = 0;
  }
  if (form?.id !== 'edit-form') return;
  clearProblem(form);
  if (name === 'type') showFields(form);
  if (name === 'quick') form.elements.every.value = value;
  if (name === 'every') for (const q of form.elements.quick) q.checked = q.value === value;
  if (name === 'icon') document.getElementById('icon-button').replaceChildren(tile(value));
});

app.addEventListener('change', async (e) => {
  const { dataset, form, name, checked, type, value } = e.target;
  if (dataset.tick) {
    if (!checked) return actions.undo({ id: dataset.tick });
    burst(e.target);
    busy = true; // hold redraws while the tick and strike-through play
    if (!calm.matches) await new Promise((r) => setTimeout(r, 420));
    busy = false;
    await actions.done({ id: dataset.tick });
  } else if (dataset.toggle) {
    await run({ type: 'toggle', id: dataset.toggle, on: checked });
    refresh();
  } else if (form?.id === 'settings-form') {
    const problem = await send({ type: 'settings', settings: { [name]: type === 'checkbox' ? checked : value } });
    if (problem) return showProblem(form, problem);
    clearProblem(form);
    if (name === 'asWindow') refresh(); // a window has different options
  }
});

// The water follows the pointer and splashes when tapped; cards light up under it.
app.addEventListener('pointermove', (e) => {
  if (e.target.closest('.pool')) scene?.stroke(e.clientX, e.clientY, e.movementX);
  else scene?.leave();
  const card = e.target.closest('.list > li');
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty('--x', `${e.clientX - box.x}px`);
  card.style.setProperty('--y', `${e.clientY - box.y}px`);
});
app.addEventListener('pointerleave', () => scene?.leave());
app.addEventListener('click', (e) => {
  if (e.target.closest('.pool') && !e.target.closest('button')) scene?.splash(1.2, e.clientX);
});

// A ripple from where a button is pressed.
document.addEventListener('pointerdown', (e) => {
  const button = e.target.closest('button');
  if (!button || calm.matches) return;
  const box = button.getBoundingClientRect();
  button.style.setProperty('--rx', `${e.clientX - box.x}px`);
  button.style.setProperty('--ry', `${e.clientY - box.y}px`);
  button.animate([{ opacity: 0.32, clipPath: 'circle(0 at var(--rx) var(--ry))' }, { opacity: 0.2, clipPath: `circle(${box.width * 0.8}px at var(--rx) var(--ry))`, offset: 0.6 }, { opacity: 0, clipPath: `circle(${box.width}px at var(--rx) var(--ry))` }],
    { duration: 560, easing: EASE, pseudoElement: '::after' });
});

// ---------- start ----------

document.title = APP_NAME;
const problem = await send({ type: 'open' });
if (problem) toast(problem.error);
else {
  notesList = await loadNotes();
  go(view);
  // Pick up reminders that fire, or are answered, while the popup is open.
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.notes) setNotes(changes.notes.newValue);
    if (!changes.state) return;
    setState(changes.state.newValue);
    if (TABS[view.name] && !busy) refresh();
  });
  setInterval(() => TABS[view.name] && !busy && refresh(), 1000);
}
