import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ICONS } from '../extension/icons.js';
import { MIN, PRESETS, apply, cleanReminder, freshState, greeting, migrate, nextFire, nextWake, rollover, sceneHour, tick } from '../extension/core.js';

const at = (d, h, m = 0) => new Date(2026, 0, d, h, m).getTime(); // Jan 5 2026 is a Monday
const setup = (reminder, now) => {
  const s = freshState(now);
  s.reminders = []; s.next = {};
  apply(s, { type: 'save', reminder: { id: 'x', name: 'X', ...reminder } }, now);
  return s;
};
const water = { type: 'interval', every: 60, goal: 2 };

test('every preset is valid, unique and has its own icon', () => {
  for (const p of PRESETS) assert.equal(cleanReminder(p, at(5, 10)).icon, p.icon);
  for (const key of ['name', 'icon']) assert.equal(new Set(PRESETS.map((p) => p[key])).size, PRESETS.length);
  assert.equal(freshState(at(5, 10)).reminders.length, 3);
});

test('every icon has a picture', () => {
  const files = fs.readdirSync(new URL('../extension/art', import.meta.url)).sort();
  assert.deepEqual(files, Object.keys(ICONS).map((name) => `${name}.webp`).sort());
});

test('version 1 data keeps its reminders and settings', () => {
  const old = { reminders: [{ id: 'a', emoji: '💊' }, { id: 'b', emoji: '🦄' }], settings: { snooze: 5 } };
  const s = migrate(old);
  assert.deepEqual(s.reminders, [{ id: 'a', icon: 'pill' }, { id: 'b', icon: 'bell' }]);
  assert.equal(s.settings.snooze, 5);
  assert.equal(s.settings.theme, 'system');
});

test('interval fires, then repeats', () => {
  const s = setup(water, at(5, 10));
  assert.equal(s.next.x, at(5, 11));
  assert.equal(tick(s, at(5, 10, 59)).length, 0);
  assert.equal(tick(s, at(5, 11)).length, 1);
  assert.equal(s.next.x, at(5, 12));
  assert.ok(s.waiting.x);
});

test('interval waits for active hours and chosen days', () => {
  assert.equal(setup(water, at(5, 20, 30)).next.x, at(6, 9));
  assert.equal(setup({ ...water, days: [1] }, at(5, 20, 30)).next.x, at(12, 9));
});

test('active hours can cross midnight', () => {
  const s = setup(water, at(5, 10));
  apply(s, { type: 'settings', settings: { start: '22:00', end: '06:00' } }, at(5, 10));
  assert.equal(s.next.x, at(5, 22));
  assert.equal(nextFire(s.reminders[0], s, at(6, 1)), at(6, 2));
});

test('meeting the goal stops the reminder until tomorrow; undo restores it', () => {
  const s = setup(water, at(5, 10));
  apply(s, { type: 'done', id: 'x' }, at(5, 10, 5));
  assert.equal(s.next.x, at(5, 11, 5));
  apply(s, { type: 'done', id: 'x' }, at(5, 10, 6));
  assert.equal(s.next.x, at(6, 9));
  apply(s, { type: 'undo', id: 'x' }, at(5, 10, 7));
  assert.equal(s.next.x, at(5, 11, 7));
  rollover(s, at(6, 0, 1));
  assert.deepEqual(s.log.counts, {});
});

test('stale interval is dropped, missed daily is delivered once and marked late', () => {
  const a = setup(water, at(5, 10));
  assert.equal(tick(a, at(5, 15)).length, 0);
  assert.equal(a.next.x, at(5, 16));
  const b = setup({ type: 'daily', time: '09:00' }, at(5, 8));
  const [hit] = tick(b, at(7, 12));
  assert.equal(hit.late, true);
  assert.equal(b.next.x, at(8, 9));
  assert.equal(tick(b, at(7, 12)).length, 0);
});

test('waking slightly early does not fire twice', () => {
  const s = setup({ type: 'daily', time: '09:00' }, at(5, 8));
  assert.equal(tick(s, at(5, 9) - 500).length, 1);
  assert.equal(s.next.x, at(6, 9));
});

test('once fires once, snoozes, and disappears when done', () => {
  const s = setup({ type: 'once', at: at(5, 14) }, at(5, 10));
  assert.equal(tick(s, at(5, 14)).length, 1);
  assert.equal(nextWake(s), null);
  apply(s, { type: 'snooze', id: 'x' }, at(5, 14, 1));
  assert.equal(s.next.x, at(5, 14, 11));
  assert.equal(tick(s, at(5, 14, 11)).length, 1);
  apply(s, { type: 'done', id: 'x' }, at(5, 14, 12));
  assert.equal(s.reminders.length, 0);
});

test('pause holds timed reminders and resume does not invent missed ones', () => {
  const s = setup({ type: 'daily', time: '08:00' }, at(5, 20));
  apply(s, { type: 'pause', until: at(6, 9) }, at(5, 20));
  assert.equal(nextWake(s), at(6, 9));
  apply(s, { type: 'resume' }, at(5, 20, 30));
  assert.equal(tick(s, at(5, 20, 30)).length, 0);
  assert.equal(s.next.x, at(6, 8));
  apply(s, { type: 'pause', until: at(6, 9) }, at(5, 21));
  assert.equal(tick(s, at(6, 8)).length, 0);
  assert.equal(tick(s, at(6, 9)).length, 1);
  assert.equal(s.pausedUntil, 0);
});

test('pause restarts interval countdown after it ends', () => {
  const s = setup(water, at(5, 10));
  apply(s, { type: 'pause', until: at(5, 11) }, at(5, 10));
  assert.equal(s.next.x, at(5, 12));
});

test('bad input is rejected; stale ids are ignored', () => {
  const now = at(5, 10);
  for (const r of [
    { name: ' ', type: 'interval', every: 5 },
    { name: 'a', type: 'interval', every: 0 },
    { name: 'a', type: 'interval', every: 5, days: [] },
    { name: 'a', type: 'daily', time: '' },
    { name: 'a', type: 'once', at: now - MIN },
    { name: 'a', type: 'once', at: NaN },
  ]) assert.throws(() => cleanReminder(r, now));
  apply(freshState(now), { type: 'done', id: 'gone' }, now);
});

test('version 2 data gains an empty task list', () => {
  const s = migrate({ version: 2, reminders: [{ id: 'a', icon: 'pill' }], settings: {} });
  assert.deepEqual([s.version, s.tasks, s.reminders[0].icon], [3, [], 'pill']);
});

test('a task reminds once, snoozes, and can be ticked and reopened', () => {
  const now = at(5, 10);
  const s = freshState(now);
  s.reminders = [];
  s.next = {};
  apply(s, { type: 'saveTask', task: { id: 't', text: ' Pay rent ', at: at(5, 11) } }, now);
  assert.equal(s.tasks[0].text, 'Pay rent');
  const [hit] = tick(s, at(5, 11));
  assert.equal(hit.reminder.name, 'Pay rent');
  assert.ok(s.waiting.t);
  apply(s, { type: 'snooze', id: 't' }, at(5, 11));
  assert.equal(s.next.t, at(5, 11, 10));
  apply(s, { type: 'saveTask', task: { ...s.tasks[0], text: 'Pay the rent' } }, at(5, 11, 1));
  assert.equal(s.next.t, at(5, 11, 10), 'renaming keeps the snooze');
  apply(s, { type: 'done', id: 't' }, at(5, 11, 2));
  assert.deepEqual([s.next, s.waiting], [{}, {}]);
  assert.equal(s.tasks[0].done, at(5, 11, 2));
  apply(s, { type: 'undo', id: 't' }, at(5, 11, 3));
  assert.equal(s.tasks[0].done, 0);
});

test('reopening a task before its time restores the reminder; delete can be undone', () => {
  const now = at(5, 10);
  const s = freshState(now);
  apply(s, { type: 'saveTask', task: { id: 't', text: 'a', at: at(5, 15) } }, now);
  apply(s, { type: 'done', id: 't' }, now);
  assert.equal(s.next.t, undefined);
  apply(s, { type: 'undo', id: 't' }, now);
  assert.equal(s.next.t, at(5, 15));
  const [task] = s.tasks;
  apply(s, { type: 'remove', id: 't' }, now);
  assert.deepEqual([s.tasks.length, s.next.t], [0, undefined]);
  apply(s, { type: 'saveTask', task, restore: true }, at(5, 16));
  assert.equal(s.tasks.length, 1);
  apply(s, { type: 'done', id: 't' }, now);
  apply(s, { type: 'clearDone' }, now);
  assert.equal(s.tasks.length, 0);
});

test('tasks need text, and a new reminder time must be ahead', () => {
  const now = at(5, 10);
  const s = freshState(now);
  assert.throws(() => apply(s, { type: 'saveTask', task: { text: ' ' } }, now), { field: 'text' });
  assert.throws(() => apply(s, { type: 'saveTask', task: { text: 'a', at: now - MIN } }, now), { field: 'at' });
});

test('the greeting follows the clock, uses the name, and counts open tasks', () => {
  const s = freshState(at(5, 8));
  const say = (h, m) => greeting(s, at(5, h, m)).hello;
  assert.deepEqual([say(4, 59), say(5), say(11, 59), say(12), say(17), say(23, 59)],
    ['Still up?', 'Good morning', 'Good morning', 'Good afternoon', 'Good evening', 'Good evening']);
  apply(s, { type: 'settings', settings: { name: '  Sam ' } }, at(5, 8));
  assert.equal(say(8), 'Good morning, Sam');
  assert.equal(say(2), 'Still up, Sam?');
  apply(s, { type: 'saveTask', task: { text: 'a' } }, at(5, 8));
  assert.equal(greeting(s, at(5, 8)).line, '1 task on your list.');
});

test('settings added later get their defaults', () => {
  const { settings } = migrate({ version: 3, reminders: [], tasks: [], settings: { snooze: 5 } });
  assert.equal(settings.greet, true);
  assert.equal(settings.asWindow, false); // people whose notifications work see no change
});

test('the scene follows the chosen sunrise and sunset', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`);
  const s = { sunrise: '07:30', sunset: '16:00' };
  near(sceneHour(s, at(5, 7, 30)), 5.6);
  near(sceneHour(s, at(5, 11, 45)), 12.4); // midday sun
  near(sceneHour(s, at(5, 16)), 19.2);
  near(sceneHour(s, at(5, 23, 45)), 0.4); // middle of the night
  for (let m = 0; m < 1440; m += 7) {
    const hour = sceneHour(s, at(5, 0, m));
    assert.ok(hour >= 0 && hour < 24);
  }
});

test('sunset has to come after sunrise', () => {
  const s = freshState(at(5, 8));
  const set = (settings) => () => apply(s, { type: 'settings', settings }, at(5, 8));
  assert.throws(set({ sunset: '05:00' }), { field: 'sunset' });
  assert.throws(set({ sunrise: '19:00' }), { field: 'sunrise' });
  set({ sunrise: '07:15' })();
  assert.equal(s.settings.sunrise, '07:15');
});
