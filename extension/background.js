import { answerSlots, syncMatches, takeNewMatches } from './lib.js';

const POLL_ALARM = 'poll-matches';
const POLL_MINUTES = 30;

/** Syncs with the server and raises one desktop notification for any unseen matches. */
async function syncAndNotify() {
  const { status, dive, matches } = await syncMatches();
  if (status !== 'ok') return;
  const fresh = await takeNewMatches(dive, matches);
  if (!fresh.length) return;

  const best = Math.max(...fresh.map((m) => m.shared));
  chrome.notifications.create(`matches:${dive.date}:${Date.now()}`, {
    type: 'basic',
    iconUrl: 'icons/icon-128.png',
    title: 'two in a krillion',
    message:
      fresh.length === 1
        ? `${fresh[0].name} shared ${best}/7 of your answers on dive #${dive.dayNumber}.`
        : `${fresh.length} new matches on dive #${dive.dayNumber}, up to ${best}/7 shared.`,
  });
}

/** Idempotent: safe to call on every service-worker start. */
async function ensurePollAlarm() {
  if (!(await chrome.alarms.get(POLL_ALARM))) {
    chrome.alarms.create(POLL_ALARM, { periodInMinutes: POLL_MINUTES });
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const { clientId } = await chrome.storage.local.get('clientId');
  // Random secret that owns our server entry; unrelated to the Krillion player id.
  if (!clientId) await chrome.storage.local.set({ clientId: crypto.randomUUID() });
  ensurePollAlarm();
});
chrome.runtime.onStartup.addListener(ensurePollAlarm);

chrome.alarms.onAlarm.addListener(({ name }) => {
  // Offline or a stale dive the server rejects: nothing to notify, try again next tick.
  if (name === POLL_ALARM) syncAndNotify().catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== 'dive-complete' || !sender.url?.startsWith('https://krillion.io/')) return;
  (async () => {
    // A new dive retires the seen-match lists of earlier ones.
    const stale = Object.keys(await chrome.storage.local.get(null))
      .filter((key) => key.startsWith('seen:') && key !== `seen:${msg.date}`);
    await chrome.storage.local.remove(stale);

    await chrome.storage.local.set({
      dive: {
        date: msg.date,
        dayNumber: msg.dayNumber,
        slots: await answerSlots(msg.date, msg.answers),
        answers: msg.answers.map((a) => a.display),
      },
    });
    await syncAndNotify().catch(() => {}); // popup surfaces errors on open
    sendResponse({ ok: true });
  })();
  return true; // keep the channel open for the async response
});
