import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialGameState } from '../src/data/gameData.ts';
import { reduceTasksArenaAction } from '../src/engine/tasksArenaActions.ts';
import { getDragonMarketPrice, getPlayerTier } from '../src/utils/economyEngine.ts';

test('يمنع استلام مكافأة الإعلان نفسها مرتين داخل حالة اللاعب', () => {
  const state = createInitialGameState();
  const ctx = { nowTs: Date.now(), blitzSecLeft: 0, effectiveCurrentUid: 'test-player' };
  const action = { type: 'WATCH_REWARDED_AD' as const, kind: 'energy' as const, adId: 'ad-unique-1' };

  const first = reduceTasksArenaAction(state, action, ctx);
  assert.equal(first?.receipt.ok, true);
  assert.equal(first?.nextState.treasury.claimedAdIds?.includes('ad-unique-1'), true);

  const second = reduceTasksArenaAction(first!.nextState, action, ctx);
  assert.equal(second?.receipt.ok, false);
  assert.match(second?.receipt.message ?? '', /مسبقاً/);
  assert.equal(second?.nextState.treasury.adsWatchedToday, first?.nextState.treasury.adsWatchedToday);
});

test('يرفض سعر بيع التنين المزور ولا يغير الحالة', () => {
  const state = createInitialGameState();
  const secondDragon = { ...state.ducks[0], id: 'dragon-2', name: 'تنين ثانٍ' };
  const stateWithTwo = { ...state, ducks: [...state.ducks, secondDragon], corn: 100000 };
  const ctx = { nowTs: Date.now(), blitzSecLeft: 0, effectiveCurrentUid: 'test-player' };

  const result = reduceTasksArenaAction(
    stateWithTwo,
    { type: 'SELL_OWN_DRAGON', duckId: secondDragon.id, cornPrice: 1 },
    ctx
  );

  assert.equal(result?.receipt.ok, false);
  assert.match(result?.receipt.message ?? '', /سعر البيع غير صالح/);
  assert.equal(result?.nextState.ducks.length, stateWithTwo.ducks.length);
  assert.equal(result?.nextState.corn, stateWithTwo.corn);

  const validPrice = getDragonMarketPrice(secondDragon, getPlayerTier(stateWithTwo));
  assert.ok(validPrice > 0);
});
