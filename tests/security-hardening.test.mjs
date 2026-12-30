import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from '../lib/rate-limit.mjs';
import { isTrustedPushEndpoint } from '../supabase/functions/shopflow-push/trusted-endpoint.mjs';

test('push delivery allows approved HTTPS services and rejects arbitrary or deceptive targets', () => {
  for (const endpoint of [
    'https://fcm.googleapis.com/fcm/send/test',
    'https://updates.push.services.mozilla.com/wpush/v2/test',
    'https://web.push.apple.com/QTest',
    'https://x.web.push.apple.com/QTest',
    'https://db5.notify.windows.com/test',
  ]) assert.equal(isTrustedPushEndpoint({ endpoint }), true, endpoint);
  for (const endpoint of [
    'http://fcm.googleapis.com/test',
    'https://127.0.0.1/test',
    'https://169.254.169.254/test',
    'https://fcm.googleapis.com.attacker.invalid/test',
    'https://fcm.googleapis.com@attacker.invalid/test',
    'https://fcm.googleapis.com:8443/test',
    'https://attacker.invalid/?host=web.push.apple.com',
    'file:///etc/passwd',
  ]) assert.equal(isTrustedPushEndpoint({ endpoint }), false, endpoint);
  assert.equal(isTrustedPushEndpoint(null), false);
});

test('per-process limiter expires buckets and fails closed at its memory bound', () => {
  let time = 0;
  const limit = createRateLimiter(2, { windowMs: 100, maxEntries: 2, now: () => time });
  assert.equal(limit('a'), false);
  assert.equal(limit('a'), false);
  assert.equal(limit('a'), true);
  assert.equal(limit('b'), false);
  assert.equal(limit('c'), true);
  time = 101;
  assert.equal(limit('c'), false);
  assert.equal(limit('a'), false);
});
