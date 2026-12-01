import crypto from 'node:crypto';

export interface TelegramAuthUser {
  id: number;
  firstName: string;
  lastName?: string;
  username?: string;
  languageCode?: string;
}

export type TelegramAuthErrorCode =
  | 'EMPTY_INIT_DATA'
  | 'INVALID_BOT_TOKEN'
  | 'INVALID_HASH'
  | 'EXPIRED_INIT_DATA'
  | 'MISSING_USER';

export class TelegramAuthError extends Error {
  public readonly code: TelegramAuthErrorCode;

  constructor(code: TelegramAuthErrorCode, message: string) {
    super(message);
    this.name = 'TelegramAuthError';
    this.code = code;
  }
}

const DEFAULT_MAX_AGE_SECONDS = 24 * 60 * 60;

function fail(code: TelegramAuthErrorCode, message: string): never {
  throw new TelegramAuthError(code, message);
}

function hasEqualHash(expected: string, actual: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(actual)) return false;
  const expectedBuffer = Buffer.from(expected, 'hex');
  const actualBuffer = Buffer.from(actual, 'hex');
  return expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

export function validateTelegramInitData(
  rawInitData: string,
  botToken: string,
  nowMs = Date.now(),
  maxAgeSeconds = DEFAULT_MAX_AGE_SECONDS,
): TelegramAuthUser {
  if (!rawInitData.trim()) fail('EMPTY_INIT_DATA', 'Telegram initData is required.');
  if (!botToken.trim()) fail('INVALID_BOT_TOKEN', 'Telegram bot token is not configured.');
  if (!Number.isFinite(maxAgeSeconds) || maxAgeSeconds <= 0) {
    fail('INVALID_BOT_TOKEN', 'Telegram initData validation configuration is invalid.');
  }

  const params = new URLSearchParams(rawInitData);
  const receivedHash = params.get('hash') ?? '';
  params.delete('hash');
  const dataCheckString = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expectedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  if (!hasEqualHash(expectedHash, receivedHash)) fail('INVALID_HASH', 'Telegram initData signature is invalid.');

  const authDateRaw = params.get('auth_date');
  const authDateSeconds = authDateRaw ? Number(authDateRaw) : NaN;
  const nowSeconds = Math.floor(nowMs / 1000);
  if (!Number.isSafeInteger(authDateSeconds) || authDateSeconds > nowSeconds || nowSeconds - authDateSeconds > maxAgeSeconds) {
    fail('EXPIRED_INIT_DATA', 'Telegram initData has expired.');
  }

  const userRaw = params.get('user');
  if (!userRaw) fail('MISSING_USER', 'Telegram user data is missing.');

  let user: Record<string, unknown>;
  try {
    user = JSON.parse(userRaw) as Record<string, unknown>;
  } catch {
    fail('MISSING_USER', 'Telegram user data is invalid.');
  }

  const id = user.id;
  const firstName = user.first_name;
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0 || typeof firstName !== 'string' || !firstName.trim()) {
    fail('MISSING_USER', 'Telegram user data is incomplete.');
  }

  return {
    id,
    firstName,
    lastName: typeof user.last_name === 'string' ? user.last_name : undefined,
    username: typeof user.username === 'string' ? user.username : undefined,
    languageCode: typeof user.language_code === 'string' ? user.language_code : undefined,
  };
}
