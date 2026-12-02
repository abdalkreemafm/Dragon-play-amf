import { createAdChainHandlers } from './adChainServerlessHandlers.ts';
import { createSupabaseAdChainStore, getSupabaseServerClient } from './adChainSupabaseStore.ts';
import type { AdChainServerlessRequest, AdChainServerlessResponse } from './adChainServerlessHandlers.ts';
import {
  PlayerIdentityError,
  resolveSupabasePlayerActorKey,
  withServerResolvedPlayer,
} from './playerIdentity.ts';

async function run(
  operation: 'get' | 'start' | 'watch' | 'claim',
  req: AdChainServerlessRequest,
  res: AdChainServerlessResponse,
) {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return res.status(503).json({ ok: false, code: 'SUPABASE_NOT_CONFIGURED' });
  }

  try {
    const playerActorKey = await resolveSupabasePlayerActorKey(req, supabase);
    const securedRequest = withServerResolvedPlayer(req, playerActorKey);
    const store = createSupabaseAdChainStore(supabase);
    return createAdChainHandlers(store)[operation](securedRequest, res);
  } catch (error) {
    if (error instanceof PlayerIdentityError) {
      const status = error.code === 'TELEGRAM_PROFILE_NOT_BOUND' ? 403 : 401;
      return res.status(status).json({ ok: false, code: error.code });
    }
    return res.status(500).json({ ok: false, code: 'PLAYER_IDENTITY_LOOKUP_FAILED' });
  }
}

export function handleAdChainGet(req: AdChainServerlessRequest, res: AdChainServerlessResponse) {
  return run('get', req, res);
}

export function handleAdChainStart(req: AdChainServerlessRequest, res: AdChainServerlessResponse) {
  return run('start', req, res);
}

export function handleAdChainWatch(req: AdChainServerlessRequest, res: AdChainServerlessResponse) {
  return run('watch', req, res);
}

export function handleAdChainClaim(req: AdChainServerlessRequest, res: AdChainServerlessResponse) {
  return run('claim', req, res);
}
