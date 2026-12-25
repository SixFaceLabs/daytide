// One sticky note in its own window.

import { NOTE_MAX, loadNotes, patchNote } from './notes.js';

const id = new URLSearchParams(location.search).get('id');
const box = document.getElementById('text');
box.maxLength = NOTE_MAX;

function show(notes) {
  const note = notes.find((n) => n.id === id);
  if (!note) return window.close(); // deleted from the popup
  document.body.dataset.color = note.color;
  document.title = note.text.trim().split('\n')[0].slice(0, 40) || 'New note';
  if (box.value !== note.text && !document.hasFocus()) box.value = note.text;
}

const { state } = await chrome.storage.local.get('state');
const theme = state?.settings.theme;
if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;

const notes = await loadNotes();
box.value = notes.find((n) => n.id === id)?.text ?? '';
show(notes);
box.focus();
box.addEventListener('input', () => patchNote(id, { text: box.value }));
chrome.storage.onChanged.addListener((changes) => changes.notes && show(changes.notes.newValue));
