import { handleAdChainClaim } from '../../server/adChainVercelHandlers.ts';
import type { AdChainServerlessRequest, AdChainServerlessResponse } from '../../server/adChainServerlessHandlers.ts';

export default async function handler(req: AdChainServerlessRequest, res: AdChainServerlessResponse) {
  return handleAdChainClaim(req, res);
}
