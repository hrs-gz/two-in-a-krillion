// Payload-less Web Push with VAPID (RFC 8292). An empty push only wakes the
// recipient's extension, which then asks this server for its matches, so no
// match data passes through the browser vendor's push service and no payload
// encryption (RFC 8291) is needed.

// Push services the extension's browsers use; anything else is refused so the
// Worker can't be pointed at arbitrary URLs.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.notify\.windows\.com$/, /^updates\.push\.services\.mozilla\.com$/];
const MAX_ENDPOINT_LENGTH = 400;
const TOKEN_LIFETIME_S = 12 * 60 * 60;
const PUSH_TTL_S = 12 * 60 * 60; // drop the wake-up if the browser stays offline longer

export function isPushEndpoint(url) {
  if (typeof url !== 'string' || url.length > MAX_ENDPOINT_LENGTH) return false;
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && PUSH_HOSTS.some((re) => re.test(hostname));
  } catch {
    return false;
  }
}

const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlDecode = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const b64urlJson = (obj) => b64url(new TextEncoder().encode(JSON.stringify(obj)));

let signer = null; // { key, publicKey }, built once per isolate

/** @param {string} jwkJson private P-256 JWK (the VAPID_PRIVATE_JWK secret) */
async function getSigner(jwkJson) {
  if (signer) return signer;
  const jwk = JSON.parse(jwkJson);
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const raw = new Uint8Array([4, ...b64urlDecode(jwk.x), ...b64urlDecode(jwk.y)]); // uncompressed point
  signer = { key, publicKey: b64url(raw) };
  return signer;
}

async function vapidHeader(endpoint, subject, { key, publicKey }) {
  const unsigned = `${b64urlJson({ typ: 'JWT', alg: 'ES256' })}.${b64urlJson({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_S,
    sub: subject,
  })}`;
  // WebCrypto returns the raw r||s signature that ES256 JWTs expect.
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
  return `vapid t=${unsigned}.${b64url(sig)}, k=${publicKey}`;
}

/**
 * Sends one empty push to each endpoint. Failures are logged, never thrown:
 * a stale endpoint just means that player hears about the match next time
 * they open the popup.
 */
export async function wakeAll(endpoints, env, subject) {
  if (!endpoints.length) return;
  if (!env.VAPID_PRIVATE_JWK) {
    console.warn('push skipped: VAPID_PRIVATE_JWK secret is not set');
    return;
  }
  const s = await getSigner(env.VAPID_PRIVATE_JWK);
  await Promise.all(endpoints.map(async (endpoint) => {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: await vapidHeader(endpoint, subject, s),
          TTL: String(PUSH_TTL_S),
          Urgency: 'high',
          'Content-Length': '0',
        },
      });
      const detail = res.ok ? '' : ` ${(await res.text()).slice(0, 120)}`;
      console.log(`push ${new URL(endpoint).hostname} -> ${res.status}${detail}`);
    } catch (err) {
      console.log(`push ${new URL(endpoint).hostname} failed: ${err.message}`);
    }
  }));
}
