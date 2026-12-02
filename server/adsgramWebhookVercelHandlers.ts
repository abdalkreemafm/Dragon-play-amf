import {
  createAdsgramWebhookHandler,
  type AdsgramWebhookRequest,
  type AdsgramWebhookResponse,
} from './adsgramWebhookServerlessHandlers.ts';
import {
  createSupabaseAdChainStore,
  getSupabaseServerClient,
} from './adChainSupabaseStore.ts';
import {
  PlayerIdentityError,
  resolveAdsgramPlayerActorKey,
} from './playerIdentity.ts';

export async function handleAdsgramRewardWebhook(
  req: AdsgramWebhookRequest,
  res: AdsgramWebhookResponse,
) {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return res.status(503).json({ ok: false, code: 'SUPABASE_NOT_CONFIGURED' });
  }
  const secret = (process.env.ADSGRAM_WEBHOOK_SECRET ?? '').trim();
  if (!secret) {
    return res.status(503).json({ ok: false, code: 'ADSGRAM_WEBHOOK_SECRET_NOT_CONFIGURED' });
  }

  const store = createSupabaseAdChainStore(supabase);
  const identityStore = {
    recordAdWatchFromAdsgramWebhook: async (
      rawUserId: string,
      params?: { adIndex?: number; proof?: string },
    ) => {
      try {
        const playerActorKey = await resolveAdsgramPlayerActorKey(rawUserId, supabase);
        return store.recordAdWatchFromAdsgramWebhook(playerActorKey, params);
      } catch (error) {
        if (error instanceof PlayerIdentityError) throw error;
        throw new Error('ADSGRAM_IDENTITY_LOOKUP_FAILED');
      }
    },
  };

  try {
    return await createAdsgramWebhookHandler(identityStore, { secret })(req, res);
  } catch (error) {
    if (error instanceof PlayerIdentityError) {
      const status = error.code === 'TELEGRAM_PROFILE_NOT_BOUND' ? 404 : 400;
      return res.status(status).json({ ok: false, code: error.code });
    }
    return res.status(500).json({ ok: false, code: 'ADSGRAM_IDENTITY_LOOKUP_FAILED' });
  }
}
