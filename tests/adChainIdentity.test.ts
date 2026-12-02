import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveAdsgramPlayerActorKey,
  withServerResolvedPlayer,
  type IdentityRequest,
} from '../server/playerIdentity.ts';

test('server-resolved player identity overrides a client-supplied actor key', () => {
  const request: IdentityRequest = {
    method: 'POST',
    headers: { authorization: 'Bearer token' },
    body: { playerActorKey: 'attacker_key', adIndex: 2 },
  };

  const secured = withServerResolvedPlayer(request, 'profile-uuid-1');

  assert.deepEqual(secured.body, { adIndex: 2, playerActorKey: 'profile-uuid-1' });
});

test('server-resolved player identity is added to GET query without trusting client identity', () => {
  const request: IdentityRequest = {
    method: 'GET',
    headers: { authorization: 'Bearer token' },
    query: { playerActorKey: 'attacker_key' },
  };

  const secured = withServerResolvedPlayer(request, 'profile-uuid-1');

  assert.deepEqual(secured.query, { playerActorKey: 'profile-uuid-1' });
});

test('AdsGram Telegram userid resolves to the bound profiles id', async () => {
  const supabase = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { id: 'profile-uuid-1' }, error: null }),
        }),
      }),
    }),
  } as any;

  const actorKey = await resolveAdsgramPlayerActorKey('987654321', supabase);

  assert.equal(actorKey, 'profile-uuid-1');
});
