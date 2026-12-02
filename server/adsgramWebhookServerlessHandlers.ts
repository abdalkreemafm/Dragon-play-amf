import crypto from 'node:crypto';

export interface AdsgramWebhookRequest {
  method?: string;
  query?: Record<string, unknown>;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface AdsgramWebhookResponse {
  status: (code: number) => AdsgramWebhookResponse;
  json: (value: unknown) => AdsgramWebhookResponse;
}

export interface AdsgramWebhookStore {
  recordAdWatchFromAdsgramWebhook: (
    rawUserId: string,
    params?: { adIndex?: number; proof?: string }
  ) => Promise<unknown>;
}

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function firstValue(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

function stringValue(value: unknown): string {
  return String(firstValue(value) ?? '').trim();
}

function configuredSecretMatches(
  configuredSecret: string | undefined,
  query: Record<string, unknown>,
  headers: Record<string, string | string[] | undefined>
): boolean {
  if (!configuredSecret) return true;
  const provided = stringValue(
    query.secret ?? query.token ?? headers['x-adsgram-secret'] ?? headers['x-adsgram-token']
  );
  const expectedBuffer = Buffer.from(configuredSecret);
  const providedBuffer = Buffer.from(provided);
  return (
    expectedBuffer.length === providedBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, providedBuffer)
  );
}

function invalid(res: AdsgramWebhookResponse) {
  return res.status(400).json({ ok: false, code: 'INVALID_INPUT' });
}

export function createAdsgramWebhookHandler(
  store: AdsgramWebhookStore,
  options: { secret?: string } = {}
) {
  return async function handleAdsgramWebhook(req: AdsgramWebhookRequest, res: AdsgramWebhookResponse) {
    const query = recordOf(req.query);
    const body = recordOf(req.body);
    const headers = req.headers ?? {};

    if (!configuredSecretMatches(options.secret?.trim(), query, headers)) {
      return res.status(401).json({ ok: false, code: 'UNAUTHORIZED_WEBHOOK' });
    }

    const rawUserId = stringValue(
      query.userid ?? query.userId ?? query.playerActorKey ?? body.userid ?? body.userId ?? body.playerActorKey
    );
    const rawAdIndex = firstValue(query.adIndex ?? body.adIndex);
    const adIndex = rawAdIndex === undefined || rawAdIndex === '' ? undefined : Number(rawAdIndex);
    const proof = stringValue(query.record ?? query.proof ?? body.proof);

    if (!rawUserId || (adIndex !== undefined && (!Number.isInteger(adIndex) || adIndex < 1 || adIndex > 20))) {
      return invalid(res);
    }

    try {
      const result = await store.recordAdWatchFromAdsgramWebhook(rawUserId, {
        adIndex,
        proof: proof || undefined,
      });
      return res.status((result as { ok?: boolean }).ok ? 200 : 403).json(result);
    } catch {
      return res.status(400).json({ ok: false, code: 'INVALID_INPUT' });
    }
  };
}
