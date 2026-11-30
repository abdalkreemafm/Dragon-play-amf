import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import {
  AD_CHAIN_LOCKED_MESSAGE_AR,
  AD_CHAIN_REWARD_SCHEDULE,
  AD_CHAIN_SOURCE,
  AD_CHAIN_TOTAL_STEPS,
  getAdChainRewardSpec,
} from '../src/data/adChainRewards.ts';
import type {
  AdChainRewardSpec,
  AdChainSpeedupTier,
  AdChainStatus,
} from '../src/data/adChainRewards.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCHEMA_PATH = path.join(__dirname, 'db', 'adChainSchema.sql');

export interface PlayerAdChainRow {
  player_actor_key: string;
  ad_index: number;
  status: AdChainStatus;
  distribution_date: string;
  watched_at: number | null;
  claimed_at: number | null;
  adsgram_proof: string | null;
  updated_at: number;
}

export interface AdChainSlotDTO {
  adIndex: number;
  status: AdChainStatus;
  distributionDate: string;
  watchedAt: number | null;
  claimedAt: number | null;
  reward: AdChainRewardSpec;
}

export interface AdChainSnapshotDTO {
  playerActorKey: string;
  distributionDate: string;
  slots: AdChainSlotDTO[];
  claimedCount: number;
  openAdIndex: number | null;
  watchedPendingAdIndex: number | null;
  totalFoodClaimed: number;
  totalEggsClaimed: number;
}

export interface StartAdAttemptResult {
  ok: boolean;
  allowed: boolean;
  code: 'OPEN' | 'READY_TO_CLAIM' | 'AD_LOCKED' | 'AD_ALREADY_CLAIMED' | 'INVALID_INPUT';
  status: AdChainStatus;
  adIndex: number;
  distributionDate: string;
  message: string;
}

export interface WatchCompleteResult {
  ok: boolean;
  rewarded: boolean;
  code: 'WATCHED' | 'SKIPPED_NO_REWARD' | 'AD_LOCKED' | 'AD_ALREADY_CLAIMED' | 'INVALID_INPUT';
  status: AdChainStatus;
  adIndex: number;
  distributionDate: string;
  message: string;
  chain: AdChainSnapshotDTO;
}

export interface ClaimAdRewardResult {
  ok: boolean;
  code: 'CLAIMED' | 'AD_LOCKED' | 'AD_NOT_WATCHED' | 'AD_ALREADY_CLAIMED' | 'DUPLICATE_DISTRIBUTION' | 'INVALID_INPUT';
  message: string;
  transactionId?: number;
  granted?: {
    adIndex: number;
    food: number;
    eggs: number;
    speedupTier: AdChainSpeedupTier | null;
  };
  nextOpenAdIndex?: number | null;
  chain: AdChainSnapshotDTO;
}

export interface TransactionRow {
  id: number;
  player_actor_key: string;
  type: 'REWARD';
  source: string;
  ad_index: number;
  distribution_date: string;
  food_amount: number;
  eggs_amount: number;
  speedup_tier: AdChainSpeedupTier | null;
  metadata_json: string | null;
  created_at: number;
}

export interface DailyDistributionRow {
  id: number;
  player_actor_key: string;
  distribution_date: string;
  source: string;
  ad_index: number;
  transaction_id: number;
  reward_summary: string;
  created_at: number;
}

export function getDistributionDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function sanitizeActorKey(rawKey: string): string {
  const trimmed = String(rawKey || '').trim();
  if (!trimmed || trimmed.length > 96 || !/^[a-zA-Z0-9:_-]+$/.test(trimmed)) {
    throw new Error('INVALID_ACTOR_KEY');
  }
  return trimmed;
}

function validateAdIndex(adIndex: number): number {
  if (!Number.isInteger(adIndex) || adIndex < 1 || adIndex > AD_CHAIN_TOTAL_STEPS) {
    throw new Error('INVALID_AD_INDEX');
  }
  return adIndex;
}

export function createAdChainStore(dbPath?: string) {
  const resolvedPath =
    dbPath ?? path.resolve(process.cwd(), '.data', 'ad_chain.sqlite');

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  if (resolvedPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec('PRAGMA foreign_keys = ON;');

  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schemaSql);

  const stmtSelectChain = db.prepare(`
    SELECT player_actor_key, ad_index, status, distribution_date, watched_at, claimed_at, adsgram_proof, updated_at
    FROM player_ad_chain
    WHERE player_actor_key = ? AND distribution_date = ?
    ORDER BY ad_index ASC
  `);

  const stmtSelectRow = db.prepare(`
    SELECT player_actor_key, ad_index, status, distribution_date, watched_at, claimed_at, adsgram_proof, updated_at
    FROM player_ad_chain
    WHERE player_actor_key = ? AND distribution_date = ? AND ad_index = ?
  `);

  const stmtInsertChainRow = db.prepare(`
    INSERT OR IGNORE INTO player_ad_chain (
      player_actor_key, ad_index, status, distribution_date, watched_at, claimed_at, adsgram_proof, updated_at
    ) VALUES (?, ?, ?, ?, NULL, NULL, NULL, ?)
  `);

  const stmtMarkWatched = db.prepare(`
    UPDATE player_ad_chain
    SET status = 'WATCHED', watched_at = ?, adsgram_proof = ?, updated_at = ?
    WHERE player_actor_key = ? AND distribution_date = ? AND ad_index = ? AND status = 'OPEN'
  `);

  const stmtMarkClaimed = db.prepare(`
    UPDATE player_ad_chain
    SET status = 'CLAIMED', claimed_at = ?, updated_at = ?
    WHERE player_actor_key = ? AND distribution_date = ? AND ad_index = ? AND status = 'WATCHED'
  `);

  const stmtUnlockNext = db.prepare(`
    UPDATE player_ad_chain
    SET status = 'OPEN', updated_at = ?
    WHERE player_actor_key = ? AND distribution_date = ? AND ad_index = ? AND status = 'LOCKED'
  `);

  const stmtInsertTransaction = db.prepare(`
    INSERT INTO transactions (
      player_actor_key, type, source, ad_index, distribution_date, food_amount, eggs_amount, speedup_tier, metadata_json, created_at
    ) VALUES (?, 'REWARD', ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const stmtInsertDistribution = db.prepare(`
    INSERT INTO daily_distributions (
      player_actor_key, distribution_date, source, ad_index, transaction_id, reward_summary, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const stmtCheckDistribution = db.prepare(`
    SELECT id FROM daily_distributions
    WHERE player_actor_key = ? AND distribution_date = ? AND source = ? AND ad_index = ?
  `);

  const stmtListTransactions = db.prepare(`
    SELECT id, player_actor_key, type, source, ad_index, distribution_date, food_amount, eggs_amount, speedup_tier, metadata_json, created_at
    FROM transactions
    WHERE player_actor_key = ? AND distribution_date = ?
    ORDER BY id ASC
  `);

  const stmtListDistributions = db.prepare(`
    SELECT id, player_actor_key, distribution_date, source, ad_index, transaction_id, reward_summary, created_at
    FROM daily_distributions
    WHERE player_actor_key = ? AND distribution_date = ?
    ORDER BY id ASC
  `);

  function runInTransaction<T>(fn: () => T): T {
    db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  function ensureDailyChainRows(actorKey: string, dateKey: string, nowMs: number): PlayerAdChainRow[] {
    const existing = stmtSelectChain.all(actorKey, dateKey) as unknown as PlayerAdChainRow[];
    if (existing.length < AD_CHAIN_TOTAL_STEPS) {
      for (let adIndex = 1; adIndex <= AD_CHAIN_TOTAL_STEPS; adIndex += 1) {
        const initialStatus: AdChainStatus = adIndex === 1 ? 'OPEN' : 'LOCKED';
        stmtInsertChainRow.run(actorKey, adIndex, initialStatus, dateKey, nowMs);
      }
      return stmtSelectChain.all(actorKey, dateKey) as unknown as PlayerAdChainRow[];
    }
    return existing;
  }

  function buildSnapshot(actorKey: string, dateKey: string, rows: PlayerAdChainRow[]): AdChainSnapshotDTO {
    let claimedCount = 0;
    let openAdIndex: number | null = null;
    let watchedPendingAdIndex: number | null = null;
    let totalFoodClaimed = 0;
    let totalEggsClaimed = 0;

    const slots: AdChainSlotDTO[] = rows.map((row) => {
      const reward = getAdChainRewardSpec(row.ad_index);
      if (row.status === 'CLAIMED') {
        claimedCount += 1;
        totalFoodClaimed += reward.food;
        totalEggsClaimed += reward.eggs;
      } else if (row.status === 'OPEN' && openAdIndex === null) {
        openAdIndex = row.ad_index;
      } else if (row.status === 'WATCHED' && watchedPendingAdIndex === null) {
        watchedPendingAdIndex = row.ad_index;
      }
      return {
        adIndex: row.ad_index,
        status: row.status,
        distributionDate: row.distribution_date,
        watchedAt: row.watched_at,
        claimedAt: row.claimed_at,
        reward,
      };
    });

    return {
      playerActorKey: actorKey,
      distributionDate: dateKey,
      slots,
      claimedCount,
      openAdIndex,
      watchedPendingAdIndex,
      totalFoodClaimed,
      totalEggsClaimed,
    };
  }

  function verifyPreviousAdCompleted(actorKey: string, dateKey: string, adIndex: number): boolean {
    if (adIndex <= 1) return true;
    const prevRow = stmtSelectRow.get(actorKey, dateKey, adIndex - 1) as unknown as PlayerAdChainRow | undefined;
    if (!prevRow) return false;
    if (prevRow.status !== 'CLAIMED' || prevRow.watched_at === null || prevRow.claimed_at === null) {
      return false;
    }
    const prevDist = stmtCheckDistribution.get(actorKey, dateKey, AD_CHAIN_SOURCE, adIndex - 1);
    return Boolean(prevDist);
  }

  function getPlayerAdChain(rawActorKey: string, nowMs = Date.now()): AdChainSnapshotDTO {
    const actorKey = sanitizeActorKey(rawActorKey);
    const dateKey = getDistributionDateKey(nowMs);
    const rows = runInTransaction(() => ensureDailyChainRows(actorKey, dateKey, nowMs));
    return buildSnapshot(actorKey, dateKey, rows);
  }

  function attemptOpenAd(rawActorKey: string, adIndexInput: number, nowMs = Date.now()): StartAdAttemptResult {
    const actorKey = sanitizeActorKey(rawActorKey);
    const adIndex = validateAdIndex(adIndexInput);
    const dateKey = getDistributionDateKey(nowMs);

    return runInTransaction(() => {
      ensureDailyChainRows(actorKey, dateKey, nowMs);
      const row = stmtSelectRow.get(actorKey, dateKey, adIndex) as unknown as PlayerAdChainRow;

      if (row.status === 'LOCKED' || !verifyPreviousAdCompleted(actorKey, dateKey, adIndex)) {
        return {
          ok: false,
          allowed: false,
          code: 'AD_LOCKED',
          status: 'LOCKED',
          adIndex,
          distributionDate: dateKey,
          message: AD_CHAIN_LOCKED_MESSAGE_AR,
        };
      }

      if (row.status === 'CLAIMED') {
        return {
          ok: false,
          allowed: false,
          code: 'AD_ALREADY_CLAIMED',
          status: 'CLAIMED',
          adIndex,
          distributionDate: dateKey,
          message: 'تم استلام مكافأة هذا الإعلان بالفعل اليوم.',
        };
      }

      if (row.status === 'WATCHED') {
        return {
          ok: true,
          allowed: true,
          code: 'READY_TO_CLAIM',
          status: 'WATCHED',
          adIndex,
          distributionDate: dateKey,
          message: 'تمت مشاهدة الإعلان مسبقاً، اضغط لاستلام المكافأة.',
        };
      }

      return {
        ok: true,
        allowed: true,
        code: 'OPEN',
        status: 'OPEN',
        adIndex,
        distributionDate: dateKey,
        message: 'الإعلان مفتوح وجاهز للمشاهدة عبر Adsgram.',
      };
    });
  }

  function recordAdWatchResult(
    rawActorKey: string,
    adIndexInput: number,
    params: { rewarded: boolean; adsgramProof?: string },
    nowMs = Date.now()
  ): WatchCompleteResult {
    const actorKey = sanitizeActorKey(rawActorKey);
    const adIndex = validateAdIndex(adIndexInput);
    const dateKey = getDistributionDateKey(nowMs);

    return runInTransaction(() => {
      const rows = ensureDailyChainRows(actorKey, dateKey, nowMs);
      const row = rows[adIndex - 1];

      if (row.status === 'LOCKED' || !verifyPreviousAdCompleted(actorKey, dateKey, adIndex)) {
        return {
          ok: false,
          rewarded: false,
          code: 'AD_LOCKED',
          status: 'LOCKED',
          adIndex,
          distributionDate: dateKey,
          message: AD_CHAIN_LOCKED_MESSAGE_AR,
          chain: buildSnapshot(actorKey, dateKey, rows),
        };
      }

      if (row.status === 'CLAIMED') {
        return {
          ok: false,
          rewarded: false,
          code: 'AD_ALREADY_CLAIMED',
          status: 'CLAIMED',
          adIndex,
          distributionDate: dateKey,
          message: 'تم استلام مكافأة هذا الإعلان بالفعل اليوم.',
          chain: buildSnapshot(actorKey, dateKey, rows),
        };
      }

      // إذا تخطى اللاعب الإعلان أو أغلقه، لا تعطه مكافأة، والإعلان يبقى OPEN
      if (!params.rewarded) {
        return {
          ok: true,
          rewarded: false,
          code: 'SKIPPED_NO_REWARD',
          status: row.status,
          adIndex,
          distributionDate: dateKey,
          message: 'تم إغلاق الإعلان قبل اكتماله، بقي الإعلان مفتوحاً بدون مكافأة.',
          chain: buildSnapshot(actorKey, dateKey, rows),
        };
      }

      const proof =
        typeof params.adsgramProof === 'string' && params.adsgramProof.trim()
          ? params.adsgramProof.trim().slice(0, 128)
          : `adsgram_onReward_${dateKey}_${adIndex}_${nowMs}`;

      if (row.status === 'OPEN') {
        stmtMarkWatched.run(nowMs, proof, nowMs, actorKey, dateKey, adIndex);
      }

      const updatedRows = stmtSelectChain.all(actorKey, dateKey) as unknown as PlayerAdChainRow[];
      return {
        ok: true,
        rewarded: true,
        code: 'WATCHED',
        status: 'WATCHED',
        adIndex,
        distributionDate: dateKey,
        message: 'تم تأكيد مشاهدة الإعلان عبر Adsgram! يمكنك استلام المكافأة الآن.',
        chain: buildSnapshot(actorKey, dateKey, updatedRows),
      };
    });
  }

  function pickGrandPrizeSpeedup(randomUnit = Math.random()): AdChainSpeedupTier {
    const pool: readonly AdChainSpeedupTier[] = ['6H', '12H', '24H'];
    const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(randomUnit * pool.length)));
    return pool[idx];
  }

  function claimAdReward(
    rawActorKey: string,
    adIndexInput: number,
    nowMs = Date.now(),
    options?: { grandPrizeOverride?: AdChainSpeedupTier }
  ): ClaimAdRewardResult {
    const actorKey = sanitizeActorKey(rawActorKey);
    const adIndex = validateAdIndex(adIndexInput);
    const dateKey = getDistributionDateKey(nowMs);

    return runInTransaction(() => {
      const rows = ensureDailyChainRows(actorKey, dateKey, nowMs);
      const row = rows[adIndex - 1];

      if (row.status === 'LOCKED' || !verifyPreviousAdCompleted(actorKey, dateKey, adIndex)) {
        return {
          ok: false,
          code: 'AD_LOCKED',
          message: AD_CHAIN_LOCKED_MESSAGE_AR,
          chain: buildSnapshot(actorKey, dateKey, rows),
        };
      }

      if (row.status === 'CLAIMED') {
        return {
          ok: false,
          code: 'AD_ALREADY_CLAIMED',
          message: 'تم استلام مكافأة هذا الإعلان بالفعل اليوم.',
          chain: buildSnapshot(actorKey, dateKey, rows),
        };
      }

      if (row.status !== 'WATCHED' || row.watched_at === null) {
        return {
          ok: false,
          code: 'AD_NOT_WATCHED',
          message: 'لا يمكن استلام المكافأة قبل تأكيد مشاهدة الإعلان كاملاً عبر Adsgram.',
          chain: buildSnapshot(actorKey, dateKey, rows),
        };
      }

      const existingDist = stmtCheckDistribution.get(actorKey, dateKey, AD_CHAIN_SOURCE, adIndex);
      if (existingDist) {
        return {
          ok: false,
          code: 'DUPLICATE_DISTRIBUTION',
          message: 'تم تسجيل توزيع هذه المكافأة مسبقاً لهذا اليوم.',
          chain: buildSnapshot(actorKey, dateKey, rows),
        };
      }

      const spec = getAdChainRewardSpec(adIndex);
      const speedupTier: AdChainSpeedupTier | null =
        adIndex === AD_CHAIN_TOTAL_STEPS
          ? options?.grandPrizeOverride ?? pickGrandPrizeSpeedup()
          : null;

      const metaJson = JSON.stringify({
        adIndex,
        adsgramProof: row.adsgram_proof,
        watchedAt: row.watched_at,
        speedupTier,
      });

      const txInsert = stmtInsertTransaction.run(
        actorKey,
        AD_CHAIN_SOURCE,
        adIndex,
        dateKey,
        spec.food,
        spec.eggs,
        speedupTier,
        metaJson,
        nowMs
      );
      const transactionId = Number(txInsert.lastInsertRowid);

      const summary = speedupTier
        ? `${spec.labelAr} [${speedupTier}]`
        : spec.labelAr;

      stmtInsertDistribution.run(
        actorKey,
        dateKey,
        AD_CHAIN_SOURCE,
        adIndex,
        transactionId,
        summary,
        nowMs
      );

      const claimedUpdate = stmtMarkClaimed.run(nowMs, nowMs, actorKey, dateKey, adIndex);
      if (claimedUpdate.changes !== 1) {
        throw new Error('CLAIM_CONFLICT');
      }

      const nextOpenAdIndex = adIndex < AD_CHAIN_TOTAL_STEPS ? adIndex + 1 : null;
      if (nextOpenAdIndex !== null) {
        stmtUnlockNext.run(nowMs, actorKey, dateKey, nextOpenAdIndex);
      }

      const updatedRows = stmtSelectChain.all(actorKey, dateKey) as unknown as PlayerAdChainRow[];
      return {
        ok: true,
        code: 'CLAIMED',
        message: `تم استلام مكافأة الإعلان #${adIndex}: ${summary}`,
        transactionId,
        granted: {
          adIndex,
          food: spec.food,
          eggs: spec.eggs,
          speedupTier,
        },
        nextOpenAdIndex,
        chain: buildSnapshot(actorKey, dateKey, updatedRows),
      };
    });
  }

  function getTransactionsForDate(rawActorKey: string, dateKey: string): TransactionRow[] {
    const actorKey = sanitizeActorKey(rawActorKey);
    return stmtListTransactions.all(actorKey, dateKey) as unknown as TransactionRow[];
  }

  function getDistributionsForDate(rawActorKey: string, dateKey: string): DailyDistributionRow[] {
    const actorKey = sanitizeActorKey(rawActorKey);
    return stmtListDistributions.all(actorKey, dateKey) as unknown as DailyDistributionRow[];
  }

  function resolveWebhookActorKey(rawUserId: string): string {
    const trimmed = String(rawUserId || '').trim();
    if (/^\d{1,32}$/.test(trimmed)) {
      return `local_tg_${trimmed}`;
    }
    return sanitizeActorKey(trimmed);
  }

  function recordAdWatchFromAdsgramWebhook(
    rawUserId: string,
    params?: { adIndex?: number; proof?: string },
    nowMs = Date.now()
  ): WatchCompleteResult {
    const actorKey = resolveWebhookActorKey(rawUserId);
    const dateKey = getDistributionDateKey(nowMs);

    return runInTransaction(() => {
      const rows = ensureDailyChainRows(actorKey, dateKey, nowMs);
      const explicitIndex =
        typeof params?.adIndex === 'number' && Number.isInteger(params.adIndex)
          ? validateAdIndex(params.adIndex)
          : null;

      const targetRow = explicitIndex
        ? rows[explicitIndex - 1]
        : rows.find((r) => r.status === 'OPEN') ?? rows.find((r) => r.status === 'WATCHED');

      if (!targetRow) {
        return {
          ok: true,
          rewarded: false,
          code: 'AD_ALREADY_CLAIMED',
          status: 'CLAIMED',
          adIndex: AD_CHAIN_TOTAL_STEPS,
          distributionDate: dateKey,
          message: 'تم إكمال واستلام جميع الإعلانات الـ 20 لهذا اليوم.',
          chain: buildSnapshot(actorKey, dateKey, rows),
        };
      }

      if (targetRow.status === 'LOCKED' || !verifyPreviousAdCompleted(actorKey, dateKey, targetRow.ad_index)) {
        return {
          ok: false,
          rewarded: false,
          code: 'AD_LOCKED',
          status: 'LOCKED',
          adIndex: targetRow.ad_index,
          distributionDate: dateKey,
          message: AD_CHAIN_LOCKED_MESSAGE_AR,
          chain: buildSnapshot(actorKey, dateKey, rows),
        };
      }

      if (targetRow.status === 'CLAIMED') {
        return {
          ok: false,
          rewarded: false,
          code: 'AD_ALREADY_CLAIMED',
          status: 'CLAIMED',
          adIndex: targetRow.ad_index,
          distributionDate: dateKey,
          message: 'تم استلام مكافأة هذا الإعلان بالفعل اليوم.',
          chain: buildSnapshot(actorKey, dateKey, rows),
        };
      }

      const proof =
        typeof params?.proof === 'string' && params.proof.trim()
          ? params.proof.trim().slice(0, 128)
          : `adsgram_s2s_${dateKey}_${targetRow.ad_index}_${nowMs}`;

      if (targetRow.status === 'OPEN') {
        stmtMarkWatched.run(nowMs, proof, nowMs, actorKey, dateKey, targetRow.ad_index);
      }

      const updatedRows = stmtSelectChain.all(actorKey, dateKey) as unknown as PlayerAdChainRow[];
      return {
        ok: true,
        rewarded: true,
        code: 'WATCHED',
        status: 'WATCHED',
        adIndex: targetRow.ad_index,
        distributionDate: dateKey,
        message: 'تم استلام إشعار Adsgram وتأكيد مشاهدة الإعلان.',
        chain: buildSnapshot(actorKey, dateKey, updatedRows),
      };
    });
  }

  function close() {
    db.close();
  }

  return {
    AD_CHAIN_REWARD_SCHEDULE,
    getPlayerAdChain,
    attemptOpenAd,
    recordAdWatchResult,
    recordAdWatchFromAdsgramWebhook,
    claimAdReward,
    getTransactionsForDate,
    getDistributionsForDate,
    close,
  };
}

let sharedStore: ReturnType<typeof createAdChainStore> | null = null;

export function getSharedAdChainStore() {
  if (!sharedStore) {
    sharedStore = createAdChainStore();
  }
  return sharedStore;
}
