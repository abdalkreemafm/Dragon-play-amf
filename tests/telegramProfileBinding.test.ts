import test from 'node:test';
import assert from 'node:assert/strict';
import { decideTelegramProfileBinding } from '../server/telegramProfileBinding.ts';

test('allows creating a profile when Telegram has no existing profile', () => {
  assert.equal(decideTelegramProfileBinding(null, 'auth-user-1'), 'create');
});

test('allows updating a profile owned by the same Auth user', () => {
  assert.equal(decideTelegramProfileBinding('auth-user-1', 'auth-user-1'), 'update');
});

test('rejects binding Telegram to a different Auth user', () => {
  assert.equal(decideTelegramProfileBinding('auth-user-1', 'auth-user-2'), 'conflict');
});
