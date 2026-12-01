import { answerSlots, syncMatches } from './lib.js';

chrome.runtime.onInstalled.addListener(async () => {
  const { clientId } = await chrome.storage.local.get('clientId');
  // Random secret that owns our server entry; unrelated to the Krillion player id.
  if (!clientId) await chrome.storage.local.set({ clientId: crypto.randomUUID() });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== 'dive-complete' || !sender.url?.startsWith('https://krillion.io/')) return;
  (async () => {
    await chrome.storage.local.set({
      dive: {
        date: msg.date,
        dayNumber: msg.dayNumber,
        slots: await answerSlots(msg.date, msg.answers),
        answers: msg.answers.map((a) => a.display),
      },
    });
    await syncMatches().catch(() => {}); // popup surfaces errors on open
    sendResponse({ ok: true });
  })();
  return true; // keep the channel open for the async response
});
