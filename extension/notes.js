// Sticky notes. They live under their own storage key and are saved directly by
// whichever window is editing them, so nothing is lost if that window closes.

export const COLORS = ['yellow', 'pink', 'blue', 'green'];
export const NOTE_MAX = 5000;

export async function loadNotes() {
  return (await chrome.storage.local.get('notes')).notes ?? [];
}

let queue = Promise.resolve();
/** Change the saved notes with `fn(notes) -> notes`. Runs one at a time. */
function change(fn) {
  const job = queue.then(async () => {
    const notes = fn(await loadNotes());
    await chrome.storage.local.set({ notes });
    return notes;
  });
  queue = job.catch(() => {});
  return job;
}

export const patchNote = (id, patch) => change((notes) => notes.map((n) => (n.id === id ? { ...n, ...patch } : n)));
export const removeNote = (id) => change((notes) => notes.filter((n) => n.id !== id));

/** Put a deleted note back where it was. */
export const restoreNote = (note, index) => change((notes) => notes.toSpliced(index, 0, note));

/** Start a note, or hand back one that is still empty. Resolves to its id. */
export async function newNote() {
  let id;
  await change((notes) => {
    const empty = notes.find((n) => !n.text.trim());
    id = empty?.id ?? crypto.randomUUID();
    if (empty) return notes;
    const color = COLORS[(COLORS.indexOf(notes[0]?.color) + 1) % COLORS.length];
    return [{ id, text: '', color }, ...notes];
  });
  return id;
}

export const nextColor = (color) => COLORS[(COLORS.indexOf(color) + 1) % COLORS.length];

/** Open a note in its own small window. */
export const popOut = (id) =>
  chrome.windows.create({ url: chrome.runtime.getURL(`note.html?id=${id}`), type: 'popup', width: 320, height: 340 });
