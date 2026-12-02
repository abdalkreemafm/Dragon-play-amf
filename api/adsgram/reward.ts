import { handleAdsgramRewardWebhook } from '../../server/adsgramWebhookVercelHandlers.ts';

export default function handler(req: any, res: any) {
  return handleAdsgramRewardWebhook(req, res);
}
