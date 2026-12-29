// Due reminders in a small window, for computers that hide notifications.

import { items } from './core.js';
import { h, icon, morph, tile } from './dom.js';

const APP_NAME = chrome.runtime.getManifest().short_name;
const list = document.getElementById('due');
let testing = location.search === '?test';
let state;

const card = (id, picture, name, message, ...buttons) => h('li', { id: `d-${id}` },
  h('div', { className: 'row' }, tile(picture), h('div', {}, h('h2', {}, name), message && h('p', { className: 'hint' }, message))),
  h('div', { className: 'acts' }, buttons));

function show(next) {
  state = next;
  const { theme, snooze } = state.settings;
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;

  const due = items(state).filter((r) => state.waiting[r.id]).sort((a, b) => state.waiting[b.id] - state.waiting[a.id]);
  if (!due.length && !testing) return window.close();
  document.title = testing ? APP_NAME : due[0].name;
  morph(list, h('ul', { id: 'due' },
    testing && card('test', 'bell', `${APP_NAME} is working`, 'This is how your reminders will look.',
      h('button', { className: 'main', 'data-type': 'test' }, icon('check'), 'Got it')),
    due.map((r) => card(r.id, r.icon, r.name, r.message,
      h('button', { className: 'main', 'data-type': 'done', 'data-id': r.id, 'aria-label': `${r.name}: done` }, icon('check'), 'Done'),
      h('button', { className: 'soft', 'data-type': 'snooze', 'data-id': r.id, 'aria-label': `${r.name}: snooze ${snooze} minutes` }, `Snooze ${snooze} min`)))));
  place();
}

/** Fit the window to its reminders, in the corner where notifications appear. */
function place() {
  const { availLeft = 0, availTop = 0, availWidth, availHeight } = screen;
  const height = Math.min(outerHeight - innerHeight + list.offsetHeight, Math.round(availHeight * 0.7));
  const left = availLeft + availWidth - outerWidth - 12;
  const top = availTop + availHeight - height - 12;
  chrome.windows.getCurrent().then(({ id }) => chrome.windows.update(id, { left, top, height })).catch(() => {}); // closed meanwhile
}

/** Two soft notes. Stays silent if the browser does not allow sound here. */
function chime() {
  const audio = new AudioContext();
  [659, 880].forEach((pitch, i) => {
    const at = audio.currentTime + 0.05 + i * 0.16;
    const note = new OscillatorNode(audio, { frequency: pitch });
    const volume = new GainNode(audio, { gain: 0 });
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(0.16, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.7);
    note.connect(volume).connect(audio.destination);
    note.start(at);
    note.stop(at + 0.7);
  });
}

list.addEventListener('click', async (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  const { type, id } = button.dataset;
  if (type === 'test') {
    testing = false;
    return show(state);
  }
  // The saved change comes back through storage and redraws the window.
  button.disabled = true;
  const reply = await chrome.runtime.sendMessage({ type, id }).catch(() => ({ error: true }));
  if (reply.error) button.disabled = false;
});

show((await chrome.storage.local.get('state')).state);
if (state.settings.sound) chime();
chrome.storage.onChanged.addListener((changes) => changes.state && show(changes.state.newValue));
