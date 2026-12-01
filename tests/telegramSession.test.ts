import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTelegramBootstrapRequest } from '../src/services/telegramSessionRequest.ts';

test('builds a bootstrap request without exposing secrets in the body', () => {
  assert.deepEqual(
    buildTelegramBootstrapRequest('raw-telegram-init-data', 'supabase-access-token'),
    {
      body: JSON.stringify({ initData: 'raw-telegram-init-data' }),
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer supabase-access-token',
      },
    }
  );
});

test('does not build a request when either client credential is empty', () => {
  assert.equal(buildTelegramBootstrapRequest('', 'supabase-access-token'), null);
  assert.equal(buildTelegramBootstrapRequest('raw-telegram-init-data', ''), null);
});
