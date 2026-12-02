// Reads the finished daily dive from Krillion's own localStorage state and
// hands the seven answers to the background worker. Read-only on the page.

const GAME_KEY = 'krillion:game:v1'; // signed-in users: krillion:account:<uid>:krillion:game:v1
const ROUNDS = 7;
const POLL_MS = 3000;

let sentDate = null;

/** @returns {object|null} newest completed daily game state, if any */
function readFinishedGame() {
  let best = null;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key !== GAME_KEY && !key.endsWith(`:${GAME_KEY}`)) continue;
    try {
      const game = JSON.parse(localStorage.getItem(key));
      // All seven results recorded means the answers are final; don't depend on
      // which phase name the results screen happens to use.
      const done = game?.results?.length === ROUNDS;
      if (done && (!best || game.date > best.date)) best = game;
    } catch {
      // Corrupt or mid-write entry; next poll retries.
    }
  }
  return best;
}

function poll() {
  const game = readFinishedGame();
  if (!game || game.date === sentDate) return;
  sentDate = game.date;
  chrome.runtime
    .sendMessage({
      type: 'dive-complete',
      date: game.date,
      dayNumber: game.dayNumber,
      // `answer` is Krillion's canonical form (aliases/typos merged); null = miss.
      answers: game.results.map((r) => ({
        promptId: r.promptId,
        answer: r.answer ?? null,
        display: r.displayAnswer ?? r.answer ?? r.rawAnswer ?? null,
      })),
    })
    .catch(() => { sentDate = null; }); // worker asleep or extension reloaded; retry
}

poll();
setInterval(poll, POLL_MS);
