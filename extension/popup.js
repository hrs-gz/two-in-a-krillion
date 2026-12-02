import { DEFAULT_API, DEFAULT_MIN_SHARED, syncMatches, takeNewMatches } from './lib.js';

const $ = (id) => document.getElementById(id);
const form = $('profile');
const selectivity = $('selectivity');

const loadProfile = async () => (await chrome.storage.sync.get('profile')).profile ?? {};
const saveProfile = async (patch) =>
  chrome.storage.sync.set({ profile: { ...(await loadProfile()), ...patch } });

/** Replaces a list's children with one <li> per item, built by `render`. */
function fillList(list, items, render) {
  list.replaceChildren(...items.map((item) => {
    const li = document.createElement('li');
    render(li, item);
    return li;
  }));
}

/** @returns {Promise<boolean>} false when the server couldn't be reached */
async function refresh() {
  let result;
  try {
    result = await syncMatches();
  } catch (err) {
    $('status').textContent = `Couldn't reach the server: ${err.message}`;
    return false;
  }
  const { status, dive, matches = [] } = result;
  if (status === 'ok') await takeNewMatches(dive, matches); // shown here, so don't notify later

  if (dive) {
    $('answers-title').hidden = false;
    fillList($('answers'), dive.answers, (li, a) => { li.textContent = a ?? '(miss)'; });
  }
  $('matches-title').hidden = status !== 'ok' || !matches.length;
  fillList($('matches'), matches, (li, m) => {
    // textContent throughout: names and contacts are untrusted.
    li.appendChild(Object.assign(document.createElement('b'), { textContent: `${m.shared}/7` }));
    li.appendChild(document.createTextNode(m.name));
    if (m.contact) li.appendChild(Object.assign(document.createElement('small'), { textContent: m.contact }));
  });

  if (status === 'no-dive') {
    $('status').textContent = "Finish today's dive on krillion.io, then reopen this.";
  } else if (status === 'no-profile') {
    $('status').textContent = 'Dive captured. Add a profile to start matching.';
    $('settings').open = true;
  } else {
    $('status').textContent = matches.length
      ? `Dive #${dive.dayNumber}: ${matches.length} match${matches.length === 1 ? '' : 'es'}.`
      : `Dive #${dive.dayNumber}: no matches at this selectivity yet.`;
  }
  return true;
}

let noteTimer;
function showSaveNote(text, warn) {
  const note = $('save-note');
  note.textContent = text;
  note.classList.toggle('warn', warn);
  note.hidden = false;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => { note.hidden = true; }, 5000);
}

selectivity.addEventListener('change', async (e) => {
  await saveProfile({ minShared: Number(e.target.value) });
  refresh();
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  const button = form.querySelector('button');
  button.disabled = true;
  button.textContent = 'Saving…';
  await saveProfile({ name: data.name.trim(), contact: data.contact.trim(), apiUrl: data.apiUrl.trim() });
  const reached = await refresh();
  button.disabled = false;
  button.textContent = 'Save';
  if (reached) {
    $('settings').open = false;
    showSaveNote('Profile saved.', false);
  } else {
    // Keep the form open: the server URL is the likely culprit.
    showSaveNote("Profile saved, but the server couldn't be reached. Check the server URL.", true);
  }
});

const profile = await loadProfile();
form.name.value = profile.name ?? '';
form.contact.value = profile.contact ?? '';
form.apiUrl.value = profile.apiUrl ?? DEFAULT_API;
selectivity.querySelector(`[value="${profile.minShared ?? DEFAULT_MIN_SHARED}"]`).checked = true;
refresh();
