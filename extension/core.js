// Pure reminder logic: no browser APIs, so it can be tested in Node.
// Every function that changes something mutates the state it is given.

import { ICONS } from './icons.js';

export const MIN = 60_000;
const LATE = 5 * MIN;
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [1, 2, 3, 4, 5];

export const DEFAULT_SETTINGS = {
  start: '09:00', // interval reminders only fire between start and end
  end: '21:00',
  snooze: 10,
  sound: true,
  stay: false,
  asWindow: false, // show due reminders in our own window instead of a notification
  theme: 'system',
  greet: true,
  name: '', // for the greeting; optional
  nameHint: true, // suggest adding a name until the greeting has been tapped
  sunrise: '06:00', // for the scene
  sunset: '18:30',
};

/** Ready-made reminders. An icon's category (in icons.js) is also the reminder's. */
export const PRESETS = [
  // health
  { icon: 'droplet', name: 'Drink water', message: 'Time for a glass of water.', type: 'interval', every: 60, goal: 8 },
  { icon: 'eye', name: 'Rest your eyes', message: 'Look at something far away for 20 seconds.', type: 'interval', every: 20 },
  { icon: 'wind', name: 'Breathe', message: 'Five slow breaths, in and out.', type: 'interval', every: 90 },
  { icon: 'pill', name: 'Take medicine', message: 'Time for your medicine.', type: 'daily', time: '09:00' },
  { icon: 'tablets', name: 'Take vitamins', message: 'Best with a bit of food.', type: 'daily', time: '08:30' },
  { icon: 'pipette', name: 'Use eye drops', message: 'Give dry eyes some relief.', type: 'interval', every: 240 },
  { icon: 'sun', name: 'Put on sunscreen', message: 'Cover your face, neck and hands.', type: 'daily', time: '10:00' },
  { icon: 'soap-dispenser-droplet', name: 'Wash your hands', message: 'Twenty seconds with soap.', type: 'interval', every: 120 },
  { icon: 'toothbrush', name: 'Brush your teeth', message: 'Two minutes, and don’t forget to floss.', type: 'daily', time: '22:00' },
  { icon: 'sparkles', name: 'Do your skincare', message: 'Cleanse, then moisturise.', type: 'daily', time: '21:30' },
  { icon: 'heart-pulse', name: 'Check blood pressure', message: 'Sit quietly for five minutes first.', type: 'daily', time: '08:00' },
  // movement
  { icon: 'stretch', name: 'Stretch', message: 'Loosen your neck, shoulders and wrists.', type: 'interval', every: 60 },
  { icon: 'person-standing', name: 'Stand up', message: 'Get out of the chair for a couple of minutes.', type: 'interval', every: 45 },
  { icon: 'armchair', name: 'Check your posture', message: 'Feet flat, shoulders down, back supported.', type: 'interval', every: 30 },
  { icon: 'footprints', name: 'Take a walk', message: 'A short walk, even just around the room.', type: 'interval', every: 120 },
  { icon: 'hand', name: 'Relax your hands', message: 'Let go of the mouse and open your fingers wide.', type: 'interval', every: 40 },
  { icon: 'rotate-cw', name: 'Roll your shoulders', message: 'Ten slow circles backwards.', type: 'interval', every: 75 },
  { icon: 'timer', name: 'Move for a minute', message: 'Squats, stairs or a quick dance.', type: 'interval', every: 90 },
  { icon: 'dumbbell', name: 'Exercise', message: 'Time to move.', type: 'daily', time: '18:00' },
  { icon: 'bike', name: 'Go for a ride', message: 'Get some air in your lungs.', type: 'daily', time: '10:00', days: [6] },
  // food
  { icon: 'egg-fried', name: 'Eat breakfast', message: 'Start the day with something in you.', type: 'daily', time: '08:00' },
  { icon: 'utensils', name: 'Eat lunch', message: 'Step away from the screen and eat.', type: 'daily', time: '13:00' },
  { icon: 'apple', name: 'Have a snack', message: 'Something small to keep you going.', type: 'daily', time: '16:00' },
  { icon: 'soup', name: 'Eat dinner', message: 'Time to eat.', type: 'daily', time: '19:30' },
  { icon: 'coffee', name: 'Last coffee of the day', message: 'Coffee after this may keep you awake tonight.', type: 'daily', time: '14:00' },
  { icon: 'chef-hat', name: 'Plan the week’s meals', message: 'Decide now, shop once.', type: 'daily', time: '11:00', days: [0] },
  // work
  { icon: 'list-checks', name: 'Plan the day', message: 'Pick the three things that matter today.', type: 'daily', time: '09:15', days: WEEKDAYS },
  { icon: 'users', name: 'Get ready for stand-up', message: 'What did you do, what’s next, what’s stuck?', type: 'daily', time: '09:55', days: WEEKDAYS },
  { icon: 'tree-palm', name: 'Take a break', message: 'Step away for five minutes.', type: 'interval', every: 50, days: WEEKDAYS },
  { icon: 'mail', name: 'Clear your inbox', message: 'Reply, file or delete.', type: 'daily', time: '16:30', days: WEEKDAYS },
  { icon: 'save', name: 'Save your work', message: 'Save now, thank yourself later.', type: 'interval', every: 30, days: WEEKDAYS },
  { icon: 'app-window', name: 'Close spare tabs', message: 'Keep what you need and close the rest.', type: 'daily', time: '15:00', days: WEEKDAYS },
  { icon: 'clock', name: 'Log your hours', message: 'Fill in your timesheet while you remember.', type: 'daily', time: '17:15', days: WEEKDAYS },
  { icon: 'hard-drive', name: 'Back up your files', message: 'Copy anything you can’t afford to lose.', type: 'daily', time: '16:00', days: [5] },
  { icon: 'calendar-check', name: 'Review the week', message: 'What went well, and what moves to next week?', type: 'daily', time: '16:30', days: [5] },
  { icon: 'flag', name: 'Finish work', message: 'Wrap up and log off.', type: 'daily', time: '17:30', days: WEEKDAYS },
  // home
  { icon: 'sprout', name: 'Water the plants', message: 'Your plants are thirsty too.', type: 'daily', time: '10:00', days: [0, 3] },
  { icon: 'paw-print', name: 'Feed the pet', message: 'Someone is waiting by the bowl.', type: 'daily', time: '07:30' },
  { icon: 'dog', name: 'Walk the dog', message: 'Grab the lead.', type: 'daily', time: '18:30' },
  { icon: 'brush-cleaning', name: 'Tidy up', message: 'Ten minutes, one room.', type: 'daily', time: '19:00' },
  { icon: 'washing-machine', name: 'Do the laundry', message: 'Put a load on.', type: 'daily', time: '10:30', days: [6] },
  { icon: 'trash-2', name: 'Take the bins out', message: 'Before the truck comes.', type: 'daily', time: '20:00', days: [1] },
  { icon: 'bed-double', name: 'Change the sheets', message: 'Fresh sheets tonight.', type: 'daily', time: '11:00', days: [0] },
  { icon: 'shopping-basket', name: 'Buy groceries', message: 'Check the fridge before you go.', type: 'daily', time: '11:30', days: [6] },
  { icon: 'receipt', name: 'Check your bills', message: 'See what is due this week.', type: 'daily', time: '18:00', days: [1] },
  { icon: 'battery-charging', name: 'Charge your devices', message: 'Phone, watch, headphones.', type: 'daily', time: '22:15' },
  // mind
  { icon: 'flower-2', name: 'Meditate', message: 'Sit still for five minutes.', type: 'daily', time: '07:45' },
  { icon: 'notebook-pen', name: 'Write in your journal', message: 'A few honest lines are enough.', type: 'daily', time: '21:00' },
  { icon: 'heart', name: 'Note a good thing', message: 'What went right today?', type: 'daily', time: '20:30' },
  { icon: 'book-open', name: 'Read a few pages', message: 'Pick up where you left off.', type: 'daily', time: '21:15' },
  { icon: 'trees', name: 'Get outside', message: 'Daylight does you good.', type: 'daily', time: '12:30' },
  { icon: 'phone', name: 'Call family', message: 'Check in with someone you love.', type: 'daily', time: '17:00', days: [0] },
  { icon: 'languages', name: 'Practise a language', message: 'Ten minutes counts.', type: 'daily', time: '19:15' },
  { icon: 'music', name: 'Play some music', message: 'Pick up the instrument.', type: 'daily', time: '18:45' },
  { icon: 'smartphone', name: 'Put the phone away', message: 'Leave it in another room.', type: 'daily', time: '22:00' },
  { icon: 'moon', name: 'Get ready for bed', message: 'Screens off soon.', type: 'daily', time: '22:30' },
];

const STARTERS = ['Drink water', 'Rest your eyes', 'Stretch'];

const newId = () => crypto.randomUUID();
const hm = (s) => s.split(':').map(Number);
const hours = (s) => hm(s)[0] + hm(s)[1] / 60;
const isTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s ?? '');

export function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Local time `h:m` on the day `offset` days after `ms`. Date handles DST. */
function onDay(ms, offset, h = 0, m = 0) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset, h, m).getTime();
}

/** A mistake in a form. `field` is the input to point at. */
export class InputError extends Error {
  constructor(field, message) {
    super(message);
    this.field = field;
  }
}

/** Check and normalise a reminder from the form. Throws an InputError to show the user. */
export function cleanReminder(r, now) {
  const out = {
    id: r.id || newId(),
    icon: Object.hasOwn(ICONS, r.icon) ? r.icon : 'bell',
    name: (r.name ?? '').trim().slice(0, 60),
    message: (r.message ?? '').trim().slice(0, 160),
    type: r.type,
    enabled: r.enabled !== false,
  };
  if (!out.name) throw new InputError('name', 'Give the reminder a name.');

  if (r.type === 'once') {
    out.at = Number(r.at);
    if (!(out.at > now)) throw new InputError('at', 'Pick a date and time in the future.');
    return out;
  }

  out.days = ALL_DAYS.filter((d) => (r.days ?? ALL_DAYS).includes(d));
  if (!out.days.length) throw new InputError('days', 'Pick at least one day.');

  if (r.type === 'daily') {
    if (!isTime(r.time)) throw new InputError('time', 'Pick a time.');
    out.time = r.time;
  } else if (r.type === 'interval') {
    out.every = Math.round(Number(r.every));
    if (!(out.every >= 1 && out.every <= 720)) throw new InputError('every', 'Choose between 1 and 720 minutes.');
    out.goal = Math.round(Number(r.goal) || 0);
    if (out.goal < 0 || out.goal > 20) throw new InputError('goal', 'Set a daily goal from 1 to 20, or leave it empty.');
  } else {
    throw new Error('Unknown reminder type.');
  }
  return out;
}

/** Check and normalise a task. `old` is the saved one when it is being edited. */
export function cleanTask(t, old, now) {
  const out = {
    id: t.id || newId(),
    text: (t.text ?? '').trim().slice(0, 200),
    at: Number(t.at) || 0, // optional reminder time
    done: t.done || 0, // when it was ticked off
  };
  if (!out.text) throw new InputError('text', 'Write down what needs doing.');
  if (out.at && out.at !== old?.at && !out.done && !(out.at > now)) {
    throw new InputError('at', 'Pick a reminder time in the future.');
  }
  return out;
}

/** A task seen as a one-time reminder, so both share the same scheduling. */
const asReminder = (t) => ({
  id: t.id, icon: 'list-checks', name: t.text, message: '', type: 'once', at: t.at, enabled: !t.done, task: true,
});

/** Everything that can fire: reminders, then tasks. */
export const items = (state) => [...state.reminders, ...state.tasks.map(asReminder)];

export function freshState(now) {
  const state = {
    version: 3,
    tasks: [],
    reminders: PRESETS.filter((p) => STARTERS.includes(p.name)).map((p) => cleanReminder(p, now)),
    settings: { ...DEFAULT_SETTINGS },
    pausedUntil: 0,
    next: {}, // id -> when it fires next
    waiting: {}, // id -> when it fired, until it is answered
    log: { day: dayKey(now), counts: {} },
  };
  for (const r of state.reminders) schedule(state, r, now);
  return state;
}

/** Bring state saved by an older version up to date. */
export function migrate(state) {
  state.settings = { ...DEFAULT_SETTINGS, ...state.settings }; // picks up settings added since
  if (state.version === 3) return state;
  if (state.version !== 2) emojiToIcons(state);
  state.tasks ??= [];
  state.version = 3;
  return state;
}

/** Version 1 had an emoji per reminder instead of an icon. */
function emojiToIcons(state) {
  const icons = {
    '💧': 'droplet', '👀': 'eye', '🤸': 'stretch', '🧍': 'person-standing', '🪑': 'armchair', '🚶': 'footprints',
    '🌬️': 'wind', '💊': 'pill', '🍽️': 'utensils', '🍎': 'apple', '📝': 'list-checks', '🏋️': 'dumbbell',
    '🪴': 'sprout', '📞': 'phone', '🏁': 'flag', '🌙': 'moon',
  };
  for (const r of state.reminders) {
    r.icon = icons[r.emoji] ?? 'bell';
    delete r.emoji;
  }
}

/** Is `ms` a time when interval reminder `r` may fire? */
export function allowed(r, settings, ms) {
  const d = new Date(ms);
  if (!r.days.includes(d.getDay())) return false;
  const mins = d.getHours() * 60 + d.getMinutes();
  const [sh, sm] = hm(settings.start);
  const [eh, em] = hm(settings.end);
  const start = sh * 60 + sm;
  const end = eh * 60 + em;
  if (start === end) return true; // all day
  return start < end ? mins >= start && mins <= end : mins >= start || mins <= end;
}

/**
 * When should `r` fire next, strictly after `now`? null if never.
 * Intervals start counting when a pause ends. Timed reminders keep their real
 * time, and tick() holds them until the pause is over.
 */
export function nextFire(r, state, now) {
  const { settings, pausedUntil, log } = state;

  if (r.type === 'once') return r.at > now ? r.at : null;

  if (r.type === 'daily') {
    for (let i = 0; i <= 8; i++) {
      const t = onDay(now, i, ...hm(r.time));
      if (t > now && r.days.includes(new Date(t).getDay())) return t;
    }
    return null;
  }

  let t = Math.max(now, pausedUntil) + r.every * MIN;
  const goalMet = r.goal && log.day === dayKey(now) && (log.counts[r.id] ?? 0) >= r.goal;
  if (goalMet) t = Math.max(t, onDay(now, 1));
  if (allowed(r, settings, t)) return t;
  // Otherwise the next moment a permitted window opens.
  for (let i = 0; i <= 8; i++) {
    for (const c of [onDay(t, i), onDay(t, i, ...hm(settings.start))]) {
      if (c > t && allowed(r, settings, c)) return c;
    }
  }
  return null;
}

function schedule(state, r, now) {
  const t = r.enabled ? nextFire(r, state, now) : null;
  if (t === null) delete state.next[r.id];
  else state.next[r.id] = t;
}

function rescheduleIntervals(state, now) {
  for (const r of state.reminders) if (r.type === 'interval') schedule(state, r, now);
}

/** Start a new day's counts, and drop yesterday's unanswered interval reminders. */
export function rollover(state, now) {
  if (state.log.day === dayKey(now)) return;
  state.log = { day: dayKey(now), counts: {} };
  for (const r of state.reminders) if (r.type === 'interval') delete state.waiting[r.id];
}

/** Fire everything that is due. Returns [{ reminder, dueAt, late }] to show. */
export function tick(state, now) {
  if (state.pausedUntil > now + 1000) return [];
  state.pausedUntil = 0;
  const shown = [];
  for (const r of items(state)) {
    const dueAt = state.next[r.id];
    if (dueAt === undefined || dueAt > now + 1000) continue;
    const late = now - dueAt > LATE;
    // After sleep or a closed browser a stale "stretch" is noise, but a missed
    // medicine or one-time reminder still matters.
    const show = r.type !== 'interval' || (!late && allowed(r, state.settings, now));
    schedule(state, r, Math.max(now, dueAt)); // max: never re-fire if we woke a touch early
    if (show) {
      state.waiting[r.id] = now;
      shown.push({ reminder: r, dueAt, late });
    }
  }
  return shown;
}

/** When the background worker next has something to do, or null. */
export function nextWake(state) {
  const times = Object.values(state.next);
  return times.length ? Math.max(Math.min(...times), state.pausedUntil) : null;
}

// The scene is painted for a day with these sunrise and sunset hours.
export const SCENE_SUNRISE = 5.6;
export const SCENE_SUNSET = 19.2;

/** The hour to paint: the real time, stretched so the chosen sunrise and sunset fit the scene. */
export function sceneHour(settings, now) {
  const d = new Date(now);
  const hour = d.getHours() + d.getMinutes() / 60;
  const rise = hours(settings.sunrise);
  const set = hours(settings.sunset);
  const day = SCENE_SUNSET - SCENE_SUNRISE;
  if (hour >= rise && hour < set) return SCENE_SUNRISE + ((hour - rise) / (set - rise)) * day;
  const intoNight = ((hour - set + 24) % 24) / (24 - (set - rise));
  return (SCENE_SUNSET + intoNight * (24 - day)) % 24;
}

const GREETINGS = [
  // from hour, greeting, lines to go with it
  [0, 'Still up', ['Sleep will help more than one more tab.', 'Tomorrow can wait until tomorrow.', 'Be kind to future you. Rest.']],
  [5, 'Good morning', ['A fresh tide, a fresh start.', 'One good thing at a time.', 'Start with a glass of water.', 'Today has plenty of room in it.']],
  [12, 'Good afternoon', ['Halfway there. Take a breath.', 'A short walk goes a long way.', 'Keep it steady.', 'Good time for a stretch.']],
  [17, 'Good evening', ['Time to slow the pace.', 'You did enough today.', 'Let the day drift out.', 'What can wait, can wait.']],
];

/** A greeting for the time of day. The second line changes daily, or counts open tasks. */
export function greeting(state, now) {
  const d = new Date(now);
  const [, hello, lines] = GREETINGS.findLast(([from]) => d.getHours() >= from);
  const { name } = state.settings;
  const end = hello === 'Still up' ? '?' : '';
  const open = state.tasks.filter((t) => !t.done).length;
  return {
    hello: `${hello}${name ? `, ${name}` : ''}${end}`,
    line: open && hello !== 'Still up' ? `${open} ${open === 1 ? 'task' : 'tasks'} on your list.` : lines[d.getDate() % lines.length],
  };
}

/** Midnight-safe "until tomorrow": when active hours open tomorrow. */
export const tomorrowStart = (state, now) => onDay(now, 1, ...hm(state.settings.start));

/** Apply one user action. */
export function apply(state, msg, now) {
  const r = state.reminders.find((x) => x.id === msg.id);
  const counts = state.log.counts;

  switch (msg.type) {
    case 'save': {
      const clean = cleanReminder(msg.reminder, now);
      const i = state.reminders.findIndex((x) => x.id === clean.id);
      if (i < 0) state.reminders.push(clean);
      else state.reminders[i] = clean;
      delete state.waiting[clean.id];
      schedule(state, clean, now);
      return;
    }
    case 'saveTask': {
      const i = state.tasks.findIndex((x) => x.id === msg.task.id);
      const old = msg.restore ? msg.task : state.tasks[i];
      const clean = cleanTask(msg.task, old, now);
      if (i < 0) state.tasks.unshift(clean);
      else state.tasks[i] = clean;
      if (clean.at !== old?.at || msg.restore) {
        delete state.waiting[clean.id];
        schedule(state, asReminder(clean), now);
      }
      return;
    }
    case 'clearDone':
      state.tasks = state.tasks.filter((t) => !t.done);
      return;
    case 'pause':
      state.pausedUntil = msg.until;
      rescheduleIntervals(state, now);
      return;
    case 'resume':
      state.pausedUntil = 0;
      rescheduleIntervals(state, now);
      return;
    case 'settings': {
      const s = { ...state.settings, ...msg.settings };
      if (!isTime(s.start) || !isTime(s.end)) throw new InputError('start', 'Pick a start and end time.');
      s.snooze = Math.round(Number(s.snooze));
      if (!(s.snooze >= 1 && s.snooze <= 240)) throw new InputError('snooze', 'Snooze must be 1 to 240 minutes.');
      if (!['system', 'light', 'dark'].includes(s.theme)) s.theme = 'system';
      if (!isTime(s.sunrise)) throw new InputError('sunrise', 'Pick a sunrise time.');
      if (!isTime(s.sunset)) throw new InputError('sunset', 'Pick a sunset time.');
      if (hours(s.sunset) - hours(s.sunrise) < 1) throw new InputError(msg.settings.sunrise ? 'sunrise' : 'sunset', 'Sunset must be at least an hour after sunrise.');
      s.name = String(s.name ?? '').trim().slice(0, 30);
      const hoursChanged = s.start !== state.settings.start || s.end !== state.settings.end;
      state.settings = s;
      if (hoursChanged) rescheduleIntervals(state, now);
      return;
    }
  }

  const task = state.tasks.find((x) => x.id === msg.id);
  if (task) return applyToTask(state, task, msg.type, now);
  if (!r) return; // answered a notification for a reminder that was since deleted

  switch (msg.type) {
    case 'remove':
      forget(state, r);
      return;
    case 'toggle':
      r.enabled = msg.on;
      delete state.waiting[r.id];
      schedule(state, r, now);
      return;
    case 'done':
      delete state.waiting[r.id];
      if (r.type === 'once') return forget(state, r);
      counts[r.id] = (counts[r.id] ?? 0) + 1;
      if (r.type === 'interval') schedule(state, r, now); // restart the countdown
      return;
    case 'undo':
      counts[r.id] = Math.max(0, (counts[r.id] ?? 0) - 1);
      schedule(state, r, now);
      return;
    case 'snooze':
      delete state.waiting[r.id];
      state.next[r.id] = now + state.settings.snooze * MIN;
      return;
  }
}

function applyToTask(state, task, type, now) {
  delete state.waiting[task.id];
  if (type === 'snooze') {
    state.next[task.id] = now + state.settings.snooze * MIN;
    return;
  }
  if (type === 'done') task.done = now;
  if (type === 'undo') task.done = 0;
  if (type === 'remove') state.tasks = state.tasks.filter((t) => t !== task);
  if (type === 'remove') delete state.next[task.id];
  else schedule(state, asReminder(task), now);
}

function forget(state, r) {
  state.reminders = state.reminders.filter((x) => x !== r);
  delete state.next[r.id];
  delete state.waiting[r.id];
  delete state.log.counts[r.id];
}
