# Privacy Policy — Two in a Krillion

Effective date: December 2, 2026 (updated for push notifications)

Two in a Krillion is a browser extension that matches you with other users who
gave the same answers on the Krillion daily dive. This policy covers the
extension and the default matching server operated by the maintainer of
[hrs-gz/two-in-a-krillion](https://github.com/hrs-gz/two-in-a-krillion).

Two in a Krillion is an independent project. It is not affiliated with or
endorsed by Krillion.

## Summary

- Your raw answers never leave your browser.
- Nothing is sent anywhere until you save a profile in the popup.
- The server stores a hash of each answer, your selectivity, a display name,
  and an optional contact handle, for up to 3 days.
- No ads, no analytics, no sale of data.

## What the extension reads

On `krillion.io` only, the extension reads the finished daily game from the
site's local storage: the dive date, dive number, and your seven answers. It
does not read your Krillion account, player ID, cookies, or browsing activity
on any other site, and it does not change the page.

## What is stored in your browser

| Data | Where | Purpose |
|---|---|---|
| Latest dive: date, dive number, answers, answer hashes | `chrome.storage.local` | Show your answers and compute matches |
| Random client ID | `chrome.storage.local` | Lets you update your own server entry |
| Opaque keys of matches already shown | `chrome.storage.local` | Notify you once per new match |
| Push subscription endpoint | `chrome.storage.local` | Let the server wake the extension when you get a new match |
| Profile: display name, contact, server URL, selectivity | `chrome.storage.sync` | Your matching settings |

`chrome.storage.sync` is synced across your signed-in browsers by your browser
vendor (for Chrome, Google) under their own privacy policy.

## What is sent to the matching server

After you save a profile, the extension sends the following when a dive is
captured, once more about two minutes later, when you open the popup, and
when the server wakes it because of a new match:

- the dive date;
- seven truncated SHA-256 hashes, one per answer (a missed prompt is sent as empty);
- your selectivity (5+, 6+, or all 7);
- your display name and, if you entered one, your contact handle;
- your random client ID;
- your browser's push subscription endpoint, if push is available.

The server stores these as one entry per user per dive. Your IP address is
used to rate-limit requests (about 6 per minute) and is not saved with your
entry. The server runs on Cloudflare Workers, and Cloudflare processes request
metadata such as IP addresses to deliver the service and enforce that limit,
under [Cloudflare's privacy policy](https://www.cloudflare.com/privacypolicy/).

## Push notifications

The extension does not poll. When another user's entry creates a new match
with yours, the server sends an empty push message to your browser's push
service (for Chrome, Google's Firebase Cloud Messaging) at the endpoint above.
The message carries no content: it only wakes the extension, which then asks
the server for your matches directly. The push service therefore learns that
your browser received a wake-up at a given time, but not who matched you or
why. The endpoint is stored with your server entry and is never shown to other
users.

## What other users see

A user sees your **display name**, **contact handle**, and the **number of
shared answers** only when your overlap meets both your selectivity and
theirs. Answer hashes, client IDs, and push endpoints are never returned to other users.

Anything you put in the display name or contact field is visible to your
matches. Do not enter information you are not comfortable sharing with
strangers.

## A limit of hashing

Answers are hashed so the server does not receive them as plain text. Because
Krillion answers are short, common words, whoever operates the server could
guess an answer by hashing candidates and comparing. Treat your answers as
visible to the server operator.

## Retention and deletion

- Server entries expire automatically 3 days after you last changed your entry for that dive.
- To stop sharing, clear your profile or remove the extension; no further data is sent.
- Removing the extension deletes everything it stored in your browser.
- For earlier removal of a server entry, open an issue at
  <https://github.com/hrs-gz/two-in-a-krillion/issues> with your display name
  and the dive date.

## How data is used

Data is used only to find and display matches. It is not sold, not shared
with third parties other than the infrastructure provider above, not used for
advertising, and not used to determine creditworthiness or for lending.

The extension's use of information complies with the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
including the Limited Use requirements.

## Using a different server

The server URL is configurable. If you point the extension at a server run by
someone else, that operator receives the data described above and their
practices apply instead of this policy.

## Children

The extension is not directed to children under 13 and does not knowingly
collect their information.

## Changes

Updates to this policy are published in this file, with a new effective date.
The file's history is public in the repository.

## Contact

Questions or requests: <https://github.com/hrs-gz/two-in-a-krillion/issues>
