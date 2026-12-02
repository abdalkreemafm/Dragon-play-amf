import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAdsgramWebhookHandler,
  type AdsgramWebhookStore,
} from '../server/adsgramWebhookServerlessHandlers.ts';

type Request = {
  method: string;
  query?: Record<string, unknown>;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
};

type Response = {
  statusCode: number;
  body: unknown;
  status: (code: number) => Response;
  json: (value: unknown) => Response;
};

function response(): Response {
  const result = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      result.statusCode = code;
      return result;
    },
    json(value: unknown) {
      result.body = value;
      return result;
    },
  };
  return result;
}

function store(overrides: Partial<AdsgramWebhookStore> = {}): AdsgramWebhookStore {
  return {
    recordAdWatchFromAdsgramWebhook: async () => ({
      ok: true,
      rewarded: true,
      code: 'WATCHED',
    }),
    ...overrides,
  };
}

test('webhook maps userid and adIndex to the Supabase store', async () => {
  let received: unknown[] = [];
  const handler = createAdsgramWebhookHandler(store({
    recordAdWatchFromAdsgramWebhook: async (...args) => {
      received = args;
      return { ok: true, rewarded: true, code: 'WATCHED' };
    },
  }));
  const res = response();

  await handler(
    {
      method: 'GET',
      query: { userid: '987654321', adIndex: '4', proof: 'ads-proof' },
    },
    res
  );

  assert.deepEqual(received, ['987654321', { adIndex: 4, proof: 'ads-proof' }]);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ok: true, rewarded: true, code: 'WATCHED' });
});

test('webhook rejects a configured secret mismatch before touching the store', async () => {
  let called = false;
  const handler = createAdsgramWebhookHandler(
    store({
      recordAdWatchFromAdsgramWebhook: async () => {
        called = true;
        return { ok: true, rewarded: true, code: 'WATCHED' };
      },
    }),
    { secret: 'expected-secret' }
  );
  const res = response();

  await handler(
    {
      method: 'POST',
      query: { userid: '987654321', secret: 'wrong-secret' },
      body: {},
    },
    res
  );

  assert.equal(called, false);
  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { ok: false, code: 'UNAUTHORIZED_WEBHOOK' });
});

test('webhook rejects missing player id and invalid ad index', async () => {
  let called = false;
  const handler = createAdsgramWebhookHandler(
    store({
      recordAdWatchFromAdsgramWebhook: async () => {
        called = true;
        return { ok: true, rewarded: true, code: 'WATCHED' };
      },
    })
  );
  const res = response();

  await handler({ method: 'GET', query: { adIndex: '21' } }, res);

  assert.equal(called, false);
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { ok: false, code: 'INVALID_INPUT' });
});

test('webhook does not accept playerActorKey as a substitute for Telegram userid', async () => {
  let called = false;
  const handler = createAdsgramWebhookHandler(
    store({
      recordAdWatchFromAdsgramWebhook: async () => {
        called = true;
        return { ok: true, rewarded: true, code: 'WATCHED' };
      },
    })
  );
  const res = response();

  await handler({ method: 'GET', query: { playerActorKey: 'profile-uuid-1' } }, res);

  assert.equal(called, false);
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { ok: false, code: 'INVALID_INPUT' });
});
