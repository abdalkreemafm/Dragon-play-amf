export interface AdChainServerlessRequest {
  method?: string;
  query?: Record<string, unknown>;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface AdChainServerlessResponse {
  status: (code: number) => AdChainServerlessResponse;
  json: (value: unknown) => AdChainServerlessResponse;
}

export interface AdChainServerlessStore {
  getPlayerAdChain: (playerActorKey: string) => Promise<unknown>;
  attemptOpenAd: (playerActorKey: string, adIndex: number) => Promise<{ ok: boolean; allowed: boolean }>;
  recordAdWatchResult: (
    playerActorKey: string,
    adIndex: number,
    params: { rewarded: boolean; adsgramProof?: string }
  ) => Promise<{ ok: boolean; rewarded: boolean }>;
  recordAdWatchFromAdsgramWebhook: (
    rawUserId: string,
    params?: { adIndex?: number; proof?: string }
  ) => Promise<unknown>;
  claimAdReward: (playerActorKey: string, adIndex: number) => Promise<{ ok: boolean }>;
}

function bodyOf(req: AdChainServerlessRequest): Record<string, unknown> {
  return req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
}

function queryOf(req: AdChainServerlessRequest): Record<string, unknown> {
  return req.query && typeof req.query === 'object' ? req.query : {};
}

function actorKey(raw: unknown): string | null {
  const value = String(raw ?? '').trim();
  return value && value.length <= 96 && /^[a-zA-Z0-9:_-]+$/.test(value) ? value : null;
}

function adIndex(raw: unknown): number | null {
  const value = typeof raw === 'number' ? raw : Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= 20 ? value : null;
}

function invalid(res: AdChainServerlessResponse, extra: Record<string, unknown> = {}) {
  return res.status(400).json({ ok: false, code: 'INVALID_INPUT', ...extra });
}

export function createAdChainHandlers(store: AdChainServerlessStore) {
  return {
    async get(req: AdChainServerlessRequest, res: AdChainServerlessResponse) {
      const key = actorKey(queryOf(req).playerActorKey);
      if (!key) return invalid(res, { message: 'معرف اللاعب غير صالح' });
      try {
        const chain = await store.getPlayerAdChain(key);
        return res.json({ ok: true, chain });
      } catch {
        return invalid(res, { message: 'معرف اللاعب غير صالح' });
      }
    },

    async start(req: AdChainServerlessRequest, res: AdChainServerlessResponse) {
      const body = bodyOf(req);
      const key = actorKey(body.playerActorKey);
      const index = adIndex(body.adIndex);
      if (!key || index === null) return invalid(res);
      try {
        const result = await store.attemptOpenAd(key, index);
        return res.status(result.allowed ? 200 : 403).json(result);
      } catch {
        return invalid(res);
      }
    },

    async watch(req: AdChainServerlessRequest, res: AdChainServerlessResponse) {
      const body = bodyOf(req);
      const key = actorKey(body.playerActorKey);
      const index = adIndex(body.adIndex);
      if (!key || index === null) return invalid(res, { rewarded: false });
      try {
        const result = await store.recordAdWatchResult(key, index, {
          rewarded: Boolean(body.rewarded),
          adsgramProof: typeof body.adsgramProof === 'string' ? body.adsgramProof : undefined,
        });
        return res.status(result.ok ? 200 : 403).json(result);
      } catch {
        return invalid(res, { rewarded: false });
      }
    },

    async claim(req: AdChainServerlessRequest, res: AdChainServerlessResponse) {
      const body = bodyOf(req);
      const key = actorKey(body.playerActorKey);
      const index = adIndex(body.adIndex);
      if (!key || index === null) return invalid(res);
      try {
        const result = await store.claimAdReward(key, index);
        return res.status(result.ok ? 200 : 409).json(result);
      } catch {
        return invalid(res);
      }
    },
  };
}
