import test from 'node:test';
import assert from 'node:assert/strict';
import { AdminAccessError, requireAdminProfile } from '../server/adminAccess.ts';

function mockSupabase(user: { id: string } | null, profile: { id: string; role: string } | null) {
  return {
    auth: {
      async getUser() {
        return { data: { user }, error: user ? null : new Error('invalid') };
      },
    },
    from() {
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  return { data: profile, error: null };
                },
              };
            },
          };
        },
      };
    },
  } as any;
}

test('rejects an admin request without a bearer token', async () => {
  await assert.rejects(
    () => requireAdminProfile({ headers: {} }, mockSupabase({ id: 'u1' }, { id: 'u1', role: 'admin' })),
    (error: unknown) => error instanceof AdminAccessError && error.code === 'MISSING_AUTHORIZATION',
  );
});

test('rejects an authenticated player whose profile is not admin', async () => {
  await assert.rejects(
    () => requireAdminProfile({ headers: { authorization: 'Bearer token' } }, mockSupabase({ id: 'u1' }, { id: 'u1', role: 'player' })),
    (error: unknown) => error instanceof AdminAccessError && error.code === 'ADMIN_REQUIRED',
  );
});

test('returns the profile for an authenticated admin', async () => {
  const profile = { id: 'u1', role: 'admin' };
  const result = await requireAdminProfile(
    { headers: { authorization: 'Bearer token' } },
    mockSupabase({ id: 'u1' }, profile),
  );
  assert.deepEqual(result, profile);
});
