# Two in a Krillion

Chrome extension (MV3) that matches you with people who shared 5+, 6+, or all 7
of your answers on the Krillion daily dive.

## How it works
1. `content.js` reads the finished game from Krillion's localStorage (`krillion:game:v1`).
2. `background.js` hashes each canonical answer separately (truncated SHA-256, salted with date and prompt).
3. The seven hashes, your selectivity, display name, and optional contact go to the Worker.
4. The Worker counts shared answers against everyone else on that dive and returns
   those whose overlap meets both your selectivity and theirs.

5. The extension re-checks about every 30 minutes and shows a desktop notification
   for each new match.

Raw answers never leave the browser. Nothing is sent until you save a profile.
A missed prompt never counts as shared, so a dive with a miss can match at most 6/7.

## Deploy the server
```sh
cd worker
npx wrangler kv namespace create BUCKETS   # paste id into wrangler.toml
npx wrangler deploy                        # prints the workers.dev URL
```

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
- Depends on Krillion's localStorage shape; a site update can break capture.

## Privacy
See [PRIVACY.md](PRIVACY.md).
