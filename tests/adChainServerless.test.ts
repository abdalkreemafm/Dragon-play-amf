import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAdChainHandlers,
  type AdChainServerlessStore,
} from '../server/adChainServerlessHandlers.ts';

type Request = {
  method: string;
  query?: Record<string, unknown>;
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

function store(overrides: Partial<AdChainServerlessStore> = {}): AdChainServerlessStore {
  return {
    getPlayerAdChain: async () => ({ source: 'get' }),
    attemptOpenAd: async () => ({ ok: true, allowed: true, code: 'OPEN' }),
    recordAdWatchResult: async () => ({ ok: true, rewarded: true, code: 'WATCHED' }),
    recordAdWatchFromAdsgramWebhook: async () => ({ ok: true, rewarded: true, code: 'WATCHED' }),
    claimAdReward: async () => ({ ok: true, code: 'CLAIMED' }),
    ...overrides,
  };
}

test('GET handler returns the Supabase AdsGram chain snapshot', async () => {
  const handlers = createAdChainHandlers(store());
  const res = response();

  await handlers.get({ method: 'GET', query: { playerActorKey: 'player_1' } }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ok: true, chain: { source: 'get' } });
});

test('start handler forwards actor and ad index to the store', async () => {
  let received: unknown[] = [];
  const handlers = createAdChainHandlers(
    store({
      attemptOpenAd: async (...args) => {
        received = args;
        return { ok: true, allowed: true, code: 'OPEN' };
      },
    })
  );
  const res = response();

  await handlers.start({ method: 'POST', body: { playerActorKey: 'player_1', adIndex: 3 } }, res);

  assert.deepEqual(received, ['player_1', 3]);
  assert.equal(res.statusCode, 200);
});

test('watch handler rejects invalid input before calling the store', async () => {
  let called = false;
  const handlers = createAdChainHandlers(
    store({
      recordAdWatchResult: async () => {
        called = true;
        return { ok: true, rewarded: true, code: 'WATCHED' };
      },
    })
  );
  const res = response();

  await handlers.watch({ method: 'POST', body: { playerActorKey: '', adIndex: 0 } }, res);

  assert.equal(called, false);
  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.body, { ok: false, rewarded: false, code: 'INVALID_INPUT' });
});

test('claim handler maps a rejected store result to HTTP 409', async () => {
  const handlers = createAdChainHandlers(
    store({ claimAdReward: async () => ({ ok: false, code: 'AD_NOT_WATCHED' }) })
  );
  const res = response();

  await handlers.claim({ method: 'POST', body: { playerActorKey: 'player_1', adIndex: 2 } }, res);

  assert.equal(res.statusCode, 409);
  assert.deepEqual(res.body, { ok: false, code: 'AD_NOT_WATCHED' });
});
