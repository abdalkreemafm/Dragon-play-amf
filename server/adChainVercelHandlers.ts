import { createAdChainHandlers } from './adChainServerlessHandlers.ts';
import { getSupabaseAdChainStore } from './adChainSupabaseStore.ts';
import type { AdChainServerlessRequest, AdChainServerlessResponse } from './adChainServerlessHandlers.ts';

function run(
  operation: 'get' | 'start' | 'watch' | 'claim',
  req: AdChainServerlessRequest,
  res: AdChainServerlessResponse
) {
  const store = getSupabaseAdChainStore();
  if (!store) {
    return res.status(503).json({ ok: false, code: 'SUPABASE_NOT_CONFIGURED' });
  }
  return createAdChainHandlers(store)[operation](req, res);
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
