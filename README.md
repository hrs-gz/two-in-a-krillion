# Two in a Krillion

Chrome extension (MV3) that matches you with people who shared 5+, 6+, or all 7
of your answers on the Krillion daily dive.

## How it works
1. `content.js` reads the finished dive from Krillion's localStorage (`krillion:stats:v1`, which is where the site records a completed day).
2. `background.js` hashes each canonical answer separately (truncated SHA-256, salted with date and prompt).
3. The seven hashes, your selectivity, display name, and optional contact go to the Worker.
4. The Worker counts shared answers against everyone else on that dive and returns
   those whose overlap meets both your selectivity and theirs.
5. No polling. When your join creates a new match, the Worker sends the other
   player's extension an empty Web Push (VAPID, no payload). It wakes, fetches its
   matches, and both of you get a desktop notification. The extension also
   re-checks once, two minutes after capturing a dive, to cover two players
   joining at the same moment.

Raw answers never leave the browser. Nothing is sent until you save a profile.
A missed prompt never counts as shared, so a dive with a miss can match at most 6/7.

## Deploy the server
```sh
cd worker
npx wrangler kv namespace create BUCKETS   # paste id into wrangler.toml
npx wrangler secret put VAPID_PRIVATE_JWK  # private P-256 JWK for push
npx wrangler deploy                        # prints the workers.dev URL
```

The VAPID public key in `extension/lib.js` must match that secret. To run locally,
put `VAPID_PRIVATE_JWK=<jwk>` in `worker/.dev.vars` (git-ignored) and run
`npx wrangler dev`.

## Install the extension
1. `chrome://extensions` → enable Developer mode → Load unpacked → select `extension/`.
2. Open the popup → Profile → name, contact, Worker URL → Save.
3. Finish the dive on krillion.io; reopen the popup and pick 5+, 6+, or All 7.

To ship one build to friends, set `DEFAULT_API` in `extension/lib.js`.

## Limits
- Matching is among users on the same server only.
- Per-answer hashes can be dictionary-guessed by whoever runs the server.
- Rate limiting is per IP and approximate (nominally 6 joins a minute; bursts overshoot); there are no other abuse controls.
- Scans up to 20,000 players per dive.
- Push needs Chrome 121+ and Chrome running; a wake-up sent while the browser is
  offline is dropped after 12 hours, so you see that match next time you open the popup.
- Up to 20 players are woken per join.
- Depends on Krillion's localStorage shape; a site update can break capture.

## Privacy
See [PRIVACY.md](PRIVACY.md).
