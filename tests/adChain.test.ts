import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdChainStore, getDistributionDateKey } from '../server/adChainDb.ts';
import {
  AD_CHAIN_LOCKED_MESSAGE_AR,
  calculateAdChainTotals,
} from '../src/data/adChainRewards.ts';

test('الاختبار 1: لاعب شاهد الإعلان 1 (onReward) ولم يستلم مكافأته — لا يستطيع فتح الإعلان 2', () => {
  const store = createAdChainStore(':memory:');
  const actor = 'player_test_1';
  const now = new Date('2026-11-30T10:00:00').getTime();

  // بداية اليوم: الإعلان 1 مفتوح و2..20 مقفلون
  const initial = store.getPlayerAdChain(actor, now);
  assert.equal(initial.slots.length, 20);
  assert.equal(initial.slots[0].status, 'OPEN');
  for (let i = 1; i < 20; i += 1) {
    assert.equal(initial.slots[i].status, 'LOCKED');
  }

  // محاولة فتح الإعلان 2 وهو مقفل -> مرفوض ولا يفتح Adsgram
  const tryAd2BeforeWatch = store.attemptOpenAd(actor, 2, now);
  assert.equal(tryAd2BeforeWatch.allowed, false);
  assert.equal(tryAd2BeforeWatch.code, 'AD_LOCKED');
  assert.equal(tryAd2BeforeWatch.message, AD_CHAIN_LOCKED_MESSAGE_AR);

  // اللاعب يشاهد الإعلان 1 كاملاً (Adsgram onReward) لكن لم يستلم المكافأة بعد
  const watch1 = store.recordAdWatchResult(actor, 1, { rewarded: true, adsgramProof: 'proof_1' }, now);
  assert.equal(watch1.ok, true);
  assert.equal(watch1.rewarded, true);
  assert.equal(watch1.status, 'WATCHED');
  assert.equal(watch1.chain.slots[0].status, 'WATCHED');
  assert.equal(watch1.chain.slots[1].status, 'LOCKED');

  // الآن يحاول فتح الإعلان 2 قبل استلام مكافأة الإعلان 1 -> الإجابة يجب أن تكون لا!
  const tryAd2WithoutClaim = store.attemptOpenAd(actor, 2, now);
  assert.equal(tryAd2WithoutClaim.allowed, false);
  assert.equal(tryAd2WithoutClaim.code, 'AD_LOCKED');
  assert.equal(tryAd2WithoutClaim.status, 'LOCKED');
  assert.equal(tryAd2WithoutClaim.message, AD_CHAIN_LOCKED_MESSAGE_AR);

  // محاولة استلام مكافأة الإعلان 2 مباشرة بدون مشاهدة/فتح -> مرفوض
  const claim2Blocked = store.claimAdReward(actor, 2, now);
  assert.equal(claim2Blocked.ok, false);
  assert.equal(claim2Blocked.code, 'AD_LOCKED');

  store.close();
});

test('الاختبار 2: لاعب أكمل 20 إعلان — يحصل على 7000 طعام + 16 بيضة + حبة تسريع تزاوج (6/12/24 ساعة)', () => {
  const store = createAdChainStore(':memory:');
  const actor = 'player_test_2';
  const now = new Date('2026-11-30T11:00:00').getTime();
  const dateKey = getDistributionDateKey(now);

  let totalFood = 0;
  let totalEggs = 0;
  let grandPrizeTier: string | null = null;

  for (let adIndex = 1; adIndex <= 20; adIndex += 1) {
    const gate = store.attemptOpenAd(actor, adIndex, now + adIndex * 1000);
    assert.equal(gate.allowed, true, `Ad ${adIndex} should be open after claiming previous`);
    assert.equal(gate.status, 'OPEN');

    // إذا تخطى اللاعب الإعلان -> يبقى OPEN ولا يفتح الاستلام
    const skipped = store.recordAdWatchResult(
      actor,
      adIndex,
      { rewarded: false },
      now + adIndex * 1000 + 100
    );
    assert.equal(skipped.rewarded, false);
    assert.equal(skipped.status, 'OPEN');
    const claimBeforeReward = store.claimAdReward(actor, adIndex, now + adIndex * 1000 + 200);
    assert.equal(claimBeforeReward.ok, false);
    assert.equal(claimBeforeReward.code, 'AD_NOT_WATCHED');

    // مشاهدة كاملة (Adsgram onReward)
    const watched = store.recordAdWatchResult(
      actor,
      adIndex,
      { rewarded: true, adsgramProof: `proof_${adIndex}` },
      now + adIndex * 1000 + 300
    );
    assert.equal(watched.rewarded, true);
    assert.equal(watched.status, 'WATCHED');

    // استلام المكافأة في Transaction واحدة
    const claimed = store.claimAdReward(actor, adIndex, now + adIndex * 1000 + 400, {
      grandPrizeOverride: adIndex === 20 ? '24H' : undefined,
    });
    assert.equal(claimed.ok, true);
    assert.equal(claimed.code, 'CLAIMED');
    assert.ok(claimed.granted);
    totalFood += claimed.granted.food;
    totalEggs += claimed.granted.eggs;
    if (adIndex === 20) {
      grandPrizeTier = claimed.granted.speedupTier;
    }
  }

  const expected = calculateAdChainTotals();
  assert.equal(expected.totalFood, 7000);
  assert.equal(expected.totalEggs, 16);
  assert.equal(totalFood, 7000);
  assert.equal(totalEggs, 16);
  assert.equal(grandPrizeTier, '24H');

  // التحقق من تسجيل جميع المعاملات والتوزيعات اليومية لمنع التكرار
  const txRows = store.getTransactionsForDate(actor, dateKey);
  const distRows = store.getDistributionsForDate(actor, dateKey);
  assert.equal(txRows.length, 20);
  assert.equal(distRows.length, 20);
  assert.ok(txRows.every((r) => r.type === 'REWARD' && r.source === 'ADSGRAM_CHAIN'));

  // منع التكرار عند محاولة استلام أي إعلان مرة أخرى في نفس اليوم
  const duplicateClaim = store.claimAdReward(actor, 1, now + 99999);
  assert.equal(duplicateClaim.ok, false);
  assert.equal(duplicateClaim.code, 'AD_ALREADY_CLAIMED');

  // عند حلول الساعة 00:00 في اليوم التالي تتصفر السلسلة وتبدأ من 1 من جديد
  const nextMidnight = new Date('2026-12-01T00:00:05').getTime();
  const nextDayChain = store.getPlayerAdChain(actor, nextMidnight);
  assert.equal(nextDayChain.distributionDate, '2026-12-01');
  assert.equal(nextDayChain.claimedCount, 0);
  assert.equal(nextDayChain.slots[0].status, 'OPEN');
  assert.equal(nextDayChain.slots[1].status, 'LOCKED');

  store.close();
});

test('الاختبار 3: إشعار Adsgram S2S عبر userid=[userId] ينقل الإعلان المفتوح فقط إلى WATCHED ويحفظ القفل', () => {
  const store = createAdChainStore(':memory:');
  const now = new Date('2026-11-30T12:00:00').getTime();

  const webhookRes = store.recordAdWatchFromAdsgramWebhook('987654321', undefined, now);
  assert.equal(webhookRes.ok, true);
  assert.equal(webhookRes.rewarded, true);
  assert.equal(webhookRes.adIndex, 1);
  assert.equal(webhookRes.status, 'WATCHED');
  assert.equal(webhookRes.chain.playerActorKey, 'local_tg_987654321');
  assert.equal(webhookRes.chain.slots[1].status, 'LOCKED');

  const claimRes = store.claimAdReward('local_tg_987654321', 1, now + 500);
  assert.equal(claimRes.ok, true);
  assert.equal(claimRes.nextOpenAdIndex, 2);

  store.close();
});
