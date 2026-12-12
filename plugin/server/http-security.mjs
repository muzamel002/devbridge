import { timingSafeEqual } from 'node:crypto';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function parseLoopback(value, port) {
  if (typeof value !== 'string' || !value) return false;
  try {
    const url = new URL(`http://${value}`);
    return LOOPBACK_HOSTS.has(url.hostname) && url.port === String(port) &&
      url.username === '' && url.password === '' && url.pathname === '/' &&
      url.search === '' && url.hash === '';
  } catch {
    return false;
  }
}

export function isAllowedHost(host, port) {
  return parseLoopback(host, port);
}

export function isAllowedOrigin(origin, port) {
  if (origin === undefined) return true;
  if (typeof origin !== 'string' || origin === 'null') return false;
  try {
    const url = new URL(origin);
    return url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname) &&
      url.port === String(port) && url.username === '' && url.password === '' &&
      url.pathname === '/' && url.search === '' && url.hash === '';
  } catch {
    return false;
  }
}

export function hasValidBearerToken(header, expectedToken) {
  if (typeof expectedToken !== 'string' || expectedToken.length < 32) return false;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return false;
  const supplied = Buffer.from(header.slice(7));
  const expected = Buffer.from(expectedToken);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
