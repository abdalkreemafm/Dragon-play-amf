import test from 'node:test';
import assert from 'node:assert/strict';
import { readSupabaseBrowserConfig } from '../src/services/supabaseConfig.ts';

test('reads browser Supabase config from the Vite environment', () => {
  const config = readSupabaseBrowserConfig({
    VITE_SUPABASE_URL: 'https://example.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  });

  assert.deepEqual(config, {
    url: 'https://example.supabase.co',
    publishableKey: 'sb_publishable_test',
  });
});

test('returns null when a browser credential is incomplete', () => {
  assert.equal(
    readSupabaseBrowserConfig({ VITE_SUPABASE_URL: 'https://example.supabase.co' }),
    null
  );
  assert.equal(
    readSupabaseBrowserConfig({ VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' }),
    null
  );
});

test('rejects non-HTTPS Supabase URLs', () => {
  assert.equal(
    readSupabaseBrowserConfig({
      VITE_SUPABASE_URL: 'http://example.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    }),
    null
  );
});
