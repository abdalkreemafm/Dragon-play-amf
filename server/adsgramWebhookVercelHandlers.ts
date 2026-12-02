import {
  createAdsgramWebhookHandler,
  type AdsgramWebhookRequest,
  type AdsgramWebhookResponse,
} from './adsgramWebhookServerlessHandlers.ts';
import { getSupabaseAdChainStore } from './adChainSupabaseStore.ts';

export function handleAdsgramRewardWebhook(
  req: AdsgramWebhookRequest,
  res: AdsgramWebhookResponse
) {
  const store = getSupabaseAdChainStore();
  if (!store) {
    return res.status(503).json({ ok: false, code: 'SUPABASE_NOT_CONFIGURED' });
  }
  const secret = (process.env.ADSGRAM_WEBHOOK_SECRET ?? '').trim();
  if (!secret) {
    return res.status(503).json({ ok: false, code: 'ADSGRAM_WEBHOOK_SECRET_NOT_CONFIGURED' });
  }
  return createAdsgramWebhookHandler(store, {
    secret,
  })(req, res);
}
