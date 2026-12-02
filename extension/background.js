import { answerSlots, syncMatches, takeNewMatches, VAPID_PUBLIC_KEY } from './lib.js';

// No polling: when someone new matches us, the server sends an empty Web Push
// that wakes this worker, and we fetch our matches then.

// The server's store is eventually consistent (about a minute), so two players
// who join at nearly the same moment can each miss the other. One delayed
// re-check after a capture closes that gap.
const RECHECK_ALARM = 'recheck-matches';
const RECHECK_MINUTES = 2;
const PUSH_TIMEOUT_MS = 5000;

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

const sameKey = (buffer) =>
  !!buffer && btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === VAPID_PUBLIC_KEY;

/**
 * Subscribes to Web Push (silent pushes are allowed for extensions since Chrome 121)
 * and stores the endpoint for syncMatches to send. Idempotent; resubscribes if the
 * server key changed. On failure we simply aren't woken and learn of matches when
 * the popup opens.
 */
async function ensurePush() {
  try {
    return await Promise.race([
      subscribePush(),
      // Never let a stuck push service hold up capturing a dive.
      new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), PUSH_TIMEOUT_MS)),
    ]);
  } catch (err) {
    console.warn('push unavailable:', err);
    await chrome.storage.local.remove('pushEndpoint');
    return false;
  }
}

/** @returns {Promise<boolean>} whether the stored endpoint changed */
async function subscribePush() {
  let sub = await self.registration.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await self.registration.pushManager.subscribe({
    userVisibleOnly: false,
    applicationServerKey: VAPID_PUBLIC_KEY,
  });
  const { pushEndpoint } = await chrome.storage.local.get('pushEndpoint');
  if (pushEndpoint === sub.endpoint) return false;
  await chrome.storage.local.set({ pushEndpoint: sub.endpoint });
  return true;
}

// Push listeners must be registered synchronously at top level.
self.addEventListener('push', (event) => {
  event.waitUntil(syncAndNotify().catch(() => {}));
});

self.addEventListener('pushsubscriptionchange', (event) => {
  // New endpoint: tell the server, or nobody can wake us.
  event.waitUntil(ensurePush().then((changed) => changed && syncAndNotify()).catch(() => {}));
});

chrome.runtime.onInstalled.addListener(async () => {
  const { clientId } = await chrome.storage.local.get('clientId');
  // Random secret that owns our server entry; unrelated to the Krillion player id.
  if (!clientId) await chrome.storage.local.set({ clientId: crypto.randomUUID() });
  // Updating from a polling version: register the endpoint with the server right away.
  if (await ensurePush()) await syncAndNotify().catch(() => {});
});
chrome.runtime.onStartup.addListener(ensurePush);

chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === RECHECK_ALARM) syncAndNotify().catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== 'dive-complete' || !sender.url?.startsWith('https://krillion.io/')) return;
  (async () => {
    // A new dive retires the seen-match lists of earlier ones.
    const stale = Object.keys(await chrome.storage.local.get(null))
      .filter((key) => key.startsWith('seen:') && key !== `seen:${msg.date}`);
    await chrome.storage.local.remove(stale);

    // Store the dive before anything that can fail, so the popup always has it.
    await chrome.storage.local.set({
      dive: {
        date: msg.date,
        dayNumber: msg.dayNumber,
        slots: await answerSlots(msg.date, msg.answers),
        answers: msg.answers.map((a) => a.display),
      },
    });
    await ensurePush();
    await syncAndNotify().catch(() => {}); // popup surfaces errors on open
    chrome.alarms.create(RECHECK_ALARM, { delayInMinutes: RECHECK_MINUTES });
    sendResponse({ ok: true });
  })();
  return true; // keep the channel open for the async response
});
