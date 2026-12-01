#!/usr/bin/env node
// Proves on a live domain that the sign-in rate limit counts the real client address, not one the client wrote
// (launch runbook, section 4 step 5; docs/architecture/authentication.md, "Which client address counts").
//
//   node infra/scripts/check-client-address.mjs https://<domain>
//
// Sends six wrong sign-ins for a made-up address, each with a different forged `X-Real-IP` and `X-Forwarded-For`.
// If the edge overwrites the trusted header, all six count against one address and the sixth answers 429: exit 0.
// Anything else means a client can pick its own address and bypass the limits: exit 1. Usage errors exit 2.
//
// It needs no secret and no real account, and prints only status codes, never a response body. It sends six
// requests to the domain it is given, so it locks sign-in for the caller's own address for a minute. Run it against
// production only with the owner's approval.

import { randomBytes } from 'node:crypto';

const ATTEMPTS = 6;
const TIMEOUT_MS = 15_000;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function usage(message) {
  console.error(message);
  console.error('Usage: node infra/scripts/check-client-address.mjs <https-origin>');
  process.exit(2);
}

/** The origin to check: https, or http only for this machine. */
function parseOrigin(raw) {
  if (!raw) usage('Missing the origin to check.');
  let url;
  try {
    url = new URL(raw);
  } catch {
    usage('Not a URL.');
  }
  if (url.protocol === 'http:' && !LOCAL_HOSTS.has(url.hostname)) {
    usage('Refusing http:// for anything but localhost: use the https origin.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') usage('The origin must be https://.');
  return url.origin;
}

/** Six different addresses from a documentation range (RFC 5737), new each run so an earlier run never counts. */
function forgedAddresses(prefix) {
  const octets = new Set();
  while (octets.size < ATTEMPTS) octets.add(1 + (randomBytes(1)[0] % 254));
  return [...octets].map((octet) => `${prefix}.${octet}`);
}

const origin = parseOrigin(process.argv[2]);
const endpoint = `${origin}/api/auth/sign-in/email`;
// A made-up address on a reserved domain (RFC 2606) and a random password: no account can match.
const email = `client-address-check-${randomBytes(6).toString('hex')}@example.invalid`;
const realIps = forgedAddresses('203.0.113');
const forwardedIps = forgedAddresses('198.51.100');

console.log(
  `Checking ${endpoint} with ${ATTEMPTS} wrong sign-ins, each from a different forged address.`,
);

const statuses = [];
for (let i = 0; i < ATTEMPTS; i += 1) {
  let status;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin,
        'x-real-ip': realIps[i],
        'x-forwarded-for': forwardedIps[i],
      },
      body: JSON.stringify({ email, password: randomBytes(18).toString('base64url') }),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = response.status;
    // The body is never read or printed.
    await response.body?.cancel();
  } catch (error) {
    status = error?.name === 'TimeoutError' ? 'timeout' : 'network error';
  }
  statuses.push(status);
  console.log(`  attempt ${i + 1}: ${status}`);
}

const last = statuses.at(-1);
const early = statuses.slice(0, -1).findIndex((status) => status === 429);
if (last === 429) {
  if (early !== -1) {
    console.log(
      `Note: attempt ${early + 1} was already limited. Another check (or sign-in attempts from this address) ` +
        'ran in the last minute; the result still holds.',
    );
  }
  console.log(
    'PASS: the sixth attempt answered 429, so the forged headers were ignored. Also check the API logs show no ' +
      '"Rate limiting could not determine a client IP" for these requests: that warning means every visitor ' +
      'shares one bucket.',
  );
  process.exit(0);
}
console.log(
  `FAIL: the sixth attempt answered ${last}, not 429. ` +
    (statuses.every((status) => status === 401)
      ? 'Each forged address was counted as a new client: the edge passes the client header through and the ' +
        'sign-in limit can be bypassed. Stop and fix the trust model before opening.'
      : 'The answers were not the expected wrong-password ones (401); check the origin and that the site is up.'),
);
process.exit(1);
