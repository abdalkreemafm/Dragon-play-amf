import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { TelegramAuthError, validateTelegramInitData } from '../server/telegramAuth.ts';

const BOT_TOKEN = '123456:TEST_BOT_TOKEN';
const NOW = 1_700_000_000_000;

function makeInitData(fields: Record<string, string>, botToken = BOT_TOKEN): string {
  const dataCheckString = Object.entries(fields)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

test('accepts valid Telegram initData and returns normalized user data', () => {
  const raw = makeInitData({
    auth_date: String(Math.floor(NOW / 1000) - 60),
    query_id: 'AAH-test-query',
    user: JSON.stringify({ id: 987654321, first_name: 'Abdalkreem', username: 'dragon_tamer', language_code: 'ar' }),
  });

  assert.deepEqual(validateTelegramInitData(raw, BOT_TOKEN, NOW), {
    id: 987654321,
    firstName: 'Abdalkreem',
    lastName: undefined,
    username: 'dragon_tamer',
    languageCode: 'ar',
  });
});

test('rejects tampered initData', () => {
  const raw = makeInitData({
    auth_date: String(Math.floor(NOW / 1000) - 60),
    user: JSON.stringify({ id: 1, first_name: 'A' }),
  }).replace('first_name%22%3A%22A', 'first_name%22%3A%22B');

  assert.throws(() => validateTelegramInitData(raw, BOT_TOKEN, NOW), (error: unknown) =>
    error instanceof TelegramAuthError && error.code === 'INVALID_HASH'
  );
});

test('rejects expired initData', () => {
  const raw = makeInitData({
    auth_date: String(Math.floor(NOW / 1000) - 3601),
    user: JSON.stringify({ id: 1, first_name: 'A' }),
  });

  assert.throws(() => validateTelegramInitData(raw, BOT_TOKEN, NOW, 3600), (error: unknown) =>
    error instanceof TelegramAuthError && error.code === 'EXPIRED_INIT_DATA'
  );
});

test('rejects initData without a user object', () => {
  const raw = makeInitData({
    auth_date: String(Math.floor(NOW / 1000) - 60),
    query_id: 'AAH-test-query',
  });

  assert.throws(() => validateTelegramInitData(raw, BOT_TOKEN, NOW), (error: unknown) =>
    error instanceof TelegramAuthError && error.code === 'MISSING_USER'
  );
});

test('rejects an empty bot token', () => {
  const raw = makeInitData({
    auth_date: String(Math.floor(NOW / 1000) - 60),
    user: JSON.stringify({ id: 1, first_name: 'A' }),
  });

  assert.throws(() => validateTelegramInitData(raw, '', NOW), (error: unknown) =>
    error instanceof TelegramAuthError && error.code === 'INVALID_BOT_TOKEN'
  );
});
