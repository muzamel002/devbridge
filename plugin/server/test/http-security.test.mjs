import test from 'node:test';
import assert from 'node:assert/strict';
import { hasValidBearerToken, isAllowedHost, isAllowedOrigin } from '../http-security.mjs';

const port = 43822;
const token = 'a'.repeat(64);

test('allows only loopback hosts on the configured port', () => {
  assert.equal(isAllowedHost('127.0.0.1:43822', port), true);
  assert.equal(isAllowedHost('localhost:43822', port), true);
  assert.equal(isAllowedHost('example.com:43822', port), false);
  assert.equal(isAllowedHost('127.0.0.1:80', port), false);
  assert.equal(isAllowedHost('127.0.0.1.evil.test:43822', port), false);
  assert.equal(isAllowedHost(undefined, port), false);
});

test('allows absent Origin or same-origin loopback requests only', () => {
  assert.equal(isAllowedOrigin(undefined, port), true);
  assert.equal(isAllowedOrigin('http://127.0.0.1:43822', port), true);
  assert.equal(isAllowedOrigin('http://localhost:43822', port), true);
  assert.equal(isAllowedOrigin('https://attacker.test', port), false);
  assert.equal(isAllowedOrigin('null', port), false);
});

test('requires a sufficiently long exact bearer token', () => {
  assert.equal(hasValidBearerToken(`Bearer ${token}`, token), true);
  assert.equal(hasValidBearerToken('Bearer wrong', token), false);
  assert.equal(hasValidBearerToken(undefined, token), false);
  assert.equal(hasValidBearerToken(`Bearer ${token}`, ''), false);
  assert.equal(hasValidBearerToken(`Bearer ${token}`, 'short'), false);
});
