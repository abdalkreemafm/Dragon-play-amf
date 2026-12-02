import type { SupabaseClient } from '@supabase/supabase-js';

export interface IdentityRequest {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  query?: Record<string, unknown>;
  body?: unknown;
}

export class PlayerIdentityError extends Error {
  readonly code:
    | 'MISSING_AUTHORIZATION'
    | 'INVALID_SUPABASE_SESSION'
    | 'TELEGRAM_PROFILE_NOT_BOUND'
    | 'INVALID_ADSGRAM_USER_ID';

  constructor(
    code:
      | 'MISSING_AUTHORIZATION'
      | 'INVALID_SUPABASE_SESSION'
      | 'TELEGRAM_PROFILE_NOT_BOUND'
      | 'INVALID_ADSGRAM_USER_ID',
  ) {
    super(code);
    this.name = 'PlayerIdentityError';
    this.code = code;
  }
}

function headerValue(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

export function withServerResolvedPlayer<T extends IdentityRequest>(
  req: T,
  playerActorKey: string,
): T {
  const body = req.body && typeof req.body === 'object' ? { ...(req.body as Record<string, unknown>) } : {};
  const query = req.query ? { ...req.query } : {};
  delete body.playerActorKey;
  delete query.playerActorKey;

  if (req.method?.toUpperCase() === 'GET') {
    query.playerActorKey = playerActorKey;
  } else {
    body.playerActorKey = playerActorKey;
  }

  return { ...req, query, body };
}

export async function resolveSupabasePlayerActorKey(
  req: IdentityRequest,
  supabase: SupabaseClient,
): Promise<string> {
  const authorization = headerValue(req.headers?.authorization);
  if (!authorization.startsWith('Bearer ')) {
    throw new PlayerIdentityError('MISSING_AUTHORIZATION');
  }

  const accessToken = authorization.slice('Bearer '.length).trim();
  if (!accessToken) {
    throw new PlayerIdentityError('MISSING_AUTHORIZATION');
  }

  const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
  if (authError || !authData.user) {
    throw new PlayerIdentityError('INVALID_SUPABASE_SESSION');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (profileError || !profile?.id) {
    throw new PlayerIdentityError('TELEGRAM_PROFILE_NOT_BOUND');
  }

  return String(profile.id);
}

export async function resolveAdsgramPlayerActorKey(
  rawUserId: string,
  supabase: SupabaseClient,
): Promise<string> {
  const userId = rawUserId.trim();
  if (!/^\d{1,32}$/.test(userId)) {
    throw new PlayerIdentityError('INVALID_ADSGRAM_USER_ID');
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('id')
    .eq('telegram_user_id', userId)
    .maybeSingle();

  if (error || !profile?.id) {
    throw new PlayerIdentityError('TELEGRAM_PROFILE_NOT_BOUND');
  }

  return String(profile.id);
}
