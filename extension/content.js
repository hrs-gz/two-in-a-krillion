// Reads the finished daily dive from Krillion's own localStorage state and
// hands the seven answers to the background worker. Read-only on the page.
//
// Krillion keeps the dive in `krillion:game:v1` only while it is in progress.
// On the last round it deletes that key and records the day under
// `krillion:stats:v1` as history[date] = { dayNumber, results, ... }, so the
// stats key is the durable source; the game key only helps for the few seconds
// between the seventh answer and the results screen.

const STATS_KEY = 'krillion:stats:v1'; // signed-in users: krillion:account:<uid>:krillion:stats:v1
const GAME_KEY = 'krillion:game:v1';
const ROUNDS = 7;
const POLL_MS = 3000;

let sentDate = null;

const isComplete = (results) => Array.isArray(results) && results.length === ROUNDS;

/** Yields every parsed localStorage value stored under `baseKey`, guest or account-scoped. */
function* readAll(baseKey) {
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key !== baseKey && !key.endsWith(`:${baseKey}`)) continue;
    try {
      yield JSON.parse(localStorage.getItem(key));
    } catch {
      // Corrupt or mid-write entry; next poll retries.
    }
  }
}

/** @returns {{date: string, dayNumber: number, results: object[]}|null} newest completed daily dive */
function readFinishedGame() {
  let best = null;
  const consider = (date, dayNumber, results) => {
    if (typeof date === 'string' && isComplete(results) && (!best || date > best.date)) {
      best = { date, dayNumber, results };
    }
  };
  for (const stats of readAll(STATS_KEY)) {
    // Days synced down from an account can lack `results`; those are skipped.
    for (const [date, day] of Object.entries(stats?.history ?? {})) consider(date, day?.dayNumber, day?.results);
  }
  for (const game of readAll(GAME_KEY)) consider(game?.date, game?.dayNumber, game?.results);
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
