// Shared by the background worker and the popup.

export const DEFAULT_API = 'https://two-in-a-krillion.brineshoal.workers.dev'; // e.g. https://two-in-a-krillion.<you>.workers.dev
// Public half of the server's VAPID key pair; must match the Worker's VAPID_PRIVATE_JWK.
export const VAPID_PUBLIC_KEY = 'BMskSY8hqb-yA5i6zj1yM0LazrsqLoT5u9Yrz7zLTuKKBNoj3OYMlRLBb5ewBgY-ruzRA020YlnF4isVh_ORSl8';
export const SELECTIVITY = [5, 6, 7]; // minimum shared answers to count as a match
export const DEFAULT_MIN_SHARED = 7;
const SLOT_HEX_LENGTH = 12; // 48 bits per answer: ample to avoid collisions within one prompt

const normalize = (s) => s.normalize('NFKC').trim().toLowerCase();

/**
 * One truncated SHA-256 per prompt, ordered by promptId. Only these leave the browser.
 * A miss becomes null and never counts as a shared answer.
 * @returns {Promise<(string|null)[]>}
 */
export function answerSlots(date, answers) {
  const ordered = [...answers].sort((a, b) => a.promptId.localeCompare(b.promptId));
  return Promise.all(ordered.map(async ({ promptId, answer }) => {
    if (answer == null) return null;
    const bytes = new TextEncoder().encode(`two-in-a-krillion:v1\n${date}\n${promptId}\n${normalize(answer)}`);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, SLOT_HEX_LENGTH);
  }));
}

/** Upserts our entry for the dive and returns everyone who shares enough answers. */
export async function syncMatches() {
  const { profile } = await chrome.storage.sync.get('profile');
  const { dive, clientId, pushEndpoint } = await chrome.storage.local.get(['dive', 'clientId', 'pushEndpoint']);
  if (!dive?.slots) return { status: 'no-dive' };
  if (!profile?.name || !profile?.apiUrl) return { status: 'no-profile', dive };

  const res = await fetch(`${profile.apiUrl.replace(/\/$/, '')}/v1/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      date: dive.date,
      slots: dive.slots,
      minShared: profile.minShared ?? DEFAULT_MIN_SHARED,
      id: clientId,
      name: profile.name,
      contact: profile.contact ?? '',
      // Lets the server wake us when someone new matches; omitted if push is unavailable.
      ...(pushEndpoint && { push: pushEndpoint }),
    }),
  });
  if (!res.ok) throw new Error(`Server responded ${res.status}`);
  const { matches } = await res.json();

  await chrome.action.setBadgeText({ text: matches.length ? String(matches.length) : '' });
  return { status: 'ok', dive, matches };
}

// Servers older than v0.4 send no `key`; fall back to the visible fields.
const matchKey = (m) => m.key ?? `${m.name}\n${m.contact}`;

/** Records every match as seen and returns the ones not seen before on this dive. */
export async function takeNewMatches(dive, matches) {
  const storageKey = `seen:${dive.date}`;
  const { [storageKey]: seen = [] } = await chrome.storage.local.get(storageKey);
  const fresh = matches.filter((m) => !seen.includes(matchKey(m)));
  if (fresh.length) {
    await chrome.storage.local.set({ [storageKey]: [...seen, ...fresh.map(matchKey)] });
  }
  return fresh;
}
