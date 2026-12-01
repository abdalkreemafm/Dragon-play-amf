import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createClient } from '@supabase/supabase-js';

import { getSharedAdChainStore } from './server/adChainDb.ts';
import { TelegramAuthError, validateTelegramInitData } from './server/telegramAuth.ts';
import { decideTelegramProfileBinding } from './server/telegramProfileBinding.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const parsedPort = Number.parseInt(process.env.PORT ?? '', 10);
const PORT = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 3000;
const HOST = '0.0.0.0';
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  const adChainStore = getSharedAdChainStore();

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      storage: 'localStorage',
      adChainStorage: 'sqlite',
      timestamp: Date.now(),
    });
  });

  app.post('/api/telegram/verify', (req, res) => {
    const botToken = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
    if (!botToken) {
      res.status(503).json({ ok: false, code: 'TELEGRAM_NOT_CONFIGURED' });
      return;
    }

    try {
      const initData = typeof req.body?.initData === 'string' ? req.body.initData : '';
      const user = validateTelegramInitData(initData, botToken);
      res.json({ ok: true, user });
    } catch (error) {
      if (error instanceof TelegramAuthError) {
        res.status(401).json({ ok: false, code: error.code });
        return;
      }
      res.status(400).json({ ok: false, code: 'INVALID_REQUEST' });
    }
  });

  app.post('/api/telegram/bootstrap', async (req, res) => {
    const botToken = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
    const supabaseUrl = (process.env.VITE_SUPABASE_URL ?? '').trim();
    const supabaseSecretKey = (process.env.SUPABASE_SECRET_KEY ?? '').trim();
    if (!botToken || !supabaseUrl || !supabaseSecretKey) {
      res.status(503).json({ ok: false, code: 'TELEGRAM_SUPABASE_NOT_CONFIGURED' });
      return;
    }

    const authorization = String(req.headers.authorization ?? '');
    const accessToken = authorization.startsWith('Bearer ')
      ? authorization.slice('Bearer '.length).trim()
      : '';
    const initData = typeof req.body?.initData === 'string' ? req.body.initData : '';
    if (!accessToken || !initData) {
      res.status(400).json({ ok: false, code: 'MISSING_SESSION_DATA' });
      return;
    }

    try {
      const telegramUser = validateTelegramInitData(initData, botToken);
      const supabase = createClient(supabaseUrl, supabaseSecretKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: authData, error: authError } = await supabase.auth.getUser(accessToken);
      if (authError || !authData.user) {
        res.status(401).json({ ok: false, code: 'INVALID_SUPABASE_SESSION' });
        return;
      }

      const { data: existingProfile, error: lookupError } = await supabase
        .from('profiles')
        .select('id')
        .eq('telegram_user_id', telegramUser.id)
        .maybeSingle();
      if (lookupError) {
        res.status(500).json({ ok: false, code: 'PROFILE_LOOKUP_FAILED' });
        return;
      }

      const decision = decideTelegramProfileBinding(existingProfile?.id ?? null, authData.user.id);
      if (decision === 'conflict') {
        res.status(409).json({ ok: false, code: 'TELEGRAM_ALREADY_BOUND' });
        return;
      }

      const { error: profileError } = await supabase.from('profiles').upsert(
        {
          id: authData.user.id,
          telegram_user_id: telegramUser.id,
          username: telegramUser.username ?? null,
          first_name: telegramUser.firstName,
          last_name: telegramUser.lastName ?? null,
          language_code: telegramUser.languageCode ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'telegram_user_id' }
      );
      if (profileError) {
        res.status(500).json({ ok: false, code: 'PROFILE_UPSERT_FAILED' });
        return;
      }

      const [saveResult, walletResult] = await Promise.all([
        supabase.from('player_saves').upsert({ player_id: authData.user.id }, { onConflict: 'player_id', ignoreDuplicates: true }),
        supabase.from('wallets').upsert({ player_id: authData.user.id }, { onConflict: 'player_id', ignoreDuplicates: true }),
      ]);
      if (saveResult.error || walletResult.error) {
        res.status(500).json({ ok: false, code: 'PLAYER_DATA_INIT_FAILED' });
        return;
      }

      res.json({ ok: true, profileId: authData.user.id, binding: decision });
    } catch (error) {
      if (error instanceof TelegramAuthError) {
        res.status(401).json({ ok: false, code: error.code });
        return;
      }
      res.status(500).json({ ok: false, code: 'TELEGRAM_BOOTSTRAP_FAILED' });
    }
  });

  app.get('/api/ad-chain', (req, res) => {
    try {
      const playerActorKey = String(req.query.playerActorKey ?? '');
      const chain = adChainStore.getPlayerAdChain(playerActorKey);
      res.json({ ok: true, chain });
    } catch {
      res.status(400).json({ ok: false, message: 'معرف اللاعب غير صالح' });
    }
  });

  app.post('/api/ad-chain/start', (req, res) => {
    try {
      const { playerActorKey, adIndex } = req.body ?? {};
      const result = adChainStore.attemptOpenAd(String(playerActorKey ?? ''), Number(adIndex));
      res.status(result.allowed ? 200 : 403).json(result);
    } catch {
      res.status(400).json({ ok: false, allowed: false, code: 'INVALID_INPUT', message: 'بيانات الطلب غير صالحة' });
    }
  });

  app.post('/api/ad-chain/watch-complete', (req, res) => {
    try {
      const { playerActorKey, adIndex, rewarded, adsgramProof } = req.body ?? {};
      const result = adChainStore.recordAdWatchResult(
        String(playerActorKey ?? ''),
        Number(adIndex),
        {
          rewarded: Boolean(rewarded),
          adsgramProof: typeof adsgramProof === 'string' ? adsgramProof : undefined,
        }
      );
      res.status(result.ok ? 200 : 403).json(result);
    } catch {
      res.status(400).json({ ok: false, rewarded: false, code: 'INVALID_INPUT', message: 'بيانات الطلب غير صالحة' });
    }
  });

  app.post('/api/ad-chain/claim', (req, res) => {
    try {
      const { playerActorKey, adIndex } = req.body ?? {};
      const result = adChainStore.claimAdReward(String(playerActorKey ?? ''), Number(adIndex));
      res.status(result.ok ? 200 : 409).json(result);
    } catch {
      res.status(400).json({ ok: false, code: 'INVALID_INPUT', message: 'بيانات الطلب غير صالحة' });
    }
  });

  // رابط استقبال إشعار Adsgram S2S Reward Callback عند إتمام اللاعب مشاهدة الإعلان
  // الصيغة القياسية في Adsgram: https://<domain>/api/adsgram/reward?userid=[userId]
  const handleAdsgramRewardCallback = (req: express.Request, res: express.Response) => {
    try {
      const configuredSecret = (process.env.ADSGRAM_WEBHOOK_SECRET ?? '').trim();
      if (configuredSecret) {
        const providedSecret = String(
          req.query.secret ?? req.query.token ?? req.headers['x-adsgram-secret'] ?? ''
        );
        const a = Buffer.from(configuredSecret);
        const b = Buffer.from(providedSecret);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          res.status(401).json({ ok: false, message: 'Unauthorized callback' });
          return;
        }
      }

      const rawUserId = String(
        req.query.userid ??
          req.query.userId ??
          req.query.playerActorKey ??
          req.body?.userid ??
          req.body?.userId ??
          req.body?.playerActorKey ??
          ''
      );
      const rawAdIndex = req.query.adIndex ?? req.body?.adIndex;
      const parsedAdIndex =
        rawAdIndex !== undefined && rawAdIndex !== '' ? Number(rawAdIndex) : undefined;
      const rawProof = req.query.record ?? req.query.proof ?? req.body?.proof;

      const result = adChainStore.recordAdWatchFromAdsgramWebhook(rawUserId, {
        adIndex: parsedAdIndex,
        proof: typeof rawProof === 'string' && rawProof.trim() ? rawProof : undefined,
      });

      res.status(result.ok ? 200 : 403).json(result);
    } catch {
      res.status(400).json({ ok: false, message: 'Invalid Adsgram callback parameters' });
    }
  };

  app.get('/api/adsgram/reward', handleAdsgramRewardCallback);
  app.post('/api/adsgram/reward', handleAdsgramRewardCallback);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`DRAGON x AMF server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
