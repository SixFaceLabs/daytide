import { apply, freshState, migrate, nextWake, rollover, tick } from './core.js';
import { newNote, popOut } from './notes.js';

const ALARM = 'tick';
const APP_ICON = chrome.runtime.getURL('icons/128.png');
let queue = Promise.resolve();

/** Load state, change it, fire what is due, save. Runs one at a time. */
function update(msg) {
  const job = queue.then(async () => {
    const now = Date.now();
    const saved = (await chrome.storage.local.get('state')).state;
    const state = saved ? migrate(saved) : freshState(now);
    rollover(state, now);
    if (msg) apply(state, msg, now);
    const shown = tick(state, now);
    await chrome.storage.local.set({ state });

    const wake = nextWake(state);
    if (wake === null) await chrome.alarms.clear(ALARM);
    else await chrome.alarms.create(ALARM, { when: wake });

    // An answered or deleted reminder should not linger on screen.
    if (msg?.id && !state.waiting[msg.id]) await chrome.notifications.clear(msg.id);
    if (shown.length && state.settings.asWindow) await showWindow();
    else for (const item of shown) await notify(item, state.settings);
    await showBadge(state);
    return state;
  });
  queue = job.catch(() => {}); // the caller sees the error; the queue carries on
  return job;
}

async function notify({ reminder: r, dueAt, late }, settings) {
  const was = new Date(dueAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  await showNotification(r.id, {
    title: r.name,
    iconUrl: chrome.runtime.getURL(`art/${r.icon}.webp`),
    message: [r.message, late && `This was due ${was}.`].filter(Boolean).join(' ') || 'It’s time.',
    snooze: settings.snooze,
    settings,
  });
}

async function showNotification(id, { title, message, iconUrl, snooze, settings }) {
  const base = { type: 'basic', iconUrl: iconUrl ?? APP_ICON, title, message };
  await chrome.notifications.clear(id); // so a repeat pops up again instead of updating silently
  try {
    await chrome.notifications.create(id, {
      ...base,
      silent: !settings.sound,
      requireInteraction: settings.stay,
      ...(snooze && { buttons: [{ title: 'Done' }, { title: `Snooze ${snooze} min` }] }),
    });
  } catch {
    // Firefox rejects the options above. Clicking the notification still means Done.
    await chrome.notifications.create(id, base);
  }
}

/** Open the window that lists everything due, replacing an earlier one that may be buried. */
async function showWindow(query = '') {
  const { dueWindow } = await chrome.storage.session.get('dueWindow');
  if (dueWindow) await chrome.windows.remove(dueWindow).catch(() => {}); // already closed
  const url = chrome.runtime.getURL(`due.html${query}`);
  const size = { type: 'popup', width: 360, height: 200 };
  // Unfocused, so it never catches what someone is typing. Firefox may refuse that.
  const { id } = await chrome.windows.create({ url, ...size, focused: false }).catch(() => chrome.windows.create({ url, ...size }));
  // Windows opens it behind another program that is in use, so flash its taskbar button.
  await chrome.windows.update(id, { drawAttention: true }).catch(() => {});
  await chrome.storage.session.set({ dueWindow: id });
}

async function showBadge(state) {
  const waiting = Object.keys(state.waiting).length;
  const text = state.pausedUntil ? 'II' : waiting ? String(waiting) : '';
  await chrome.action.setBadgeBackgroundColor({ color: state.pausedUntil ? '#5b6b73' : '#b3401f' });
  await chrome.action.setBadgeText({ text });
}

chrome.alarms.onAlarm.addListener(() => update());
chrome.runtime.onStartup.addListener(() => update());
chrome.runtime.onInstalled.addListener(() => update());

chrome.notifications.onClicked.addListener((id) => {
  if (id === 'test') chrome.notifications.clear(id);
  else update({ type: 'done', id });
});
chrome.notifications.onButtonClicked.addListener((id, button) => {
  update({ type: button === 0 ? 'done' : 'snooze', id });
});

// Keyboard shortcut: a blank sticky note in its own window.
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'new-note') await popOut(await newNote());
});

chrome.runtime.onMessage.addListener((msg, _sender, respond) => {
  const work =
    msg.type === 'test'
      ? update().then(async (state) => {
          if (state.settings.asWindow) await showWindow('?test');
          else {
            await showNotification('test', {
              title: `${chrome.runtime.getManifest().short_name} is working`,
              message: 'This is how your reminders will look.',
              settings: state.settings,
            });
          }
          return state;
        })
      : update(msg.type === 'open' ? null : msg);
  work.then((state) => respond({ state }), (e) => respond({ error: e.message, field: e.field }));
  return true; // respond later
});
