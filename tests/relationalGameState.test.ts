import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRelationalGameRows } from '../src/services/relationalGameState.ts';
import { createInitialGameState } from '../src/data/gameData.ts';

test('maps the five currencies into the relational wallet row', () => {
  const state = createInitialGameState();
  state.corn = 123;
  state.stars = 45;
  state.AMF = 6.5;
  state.pack.allianceCoins = 19;
  state.stats.medals = 8;

  const rows = buildRelationalGameRows('player-1', state);

  assert.deepEqual(rows.wallet, {
    player_id: 'player-1',
    corn: 123,
    stars: 45,
    amf: 6.5,
    alliance_coins: 19,
    medals: 8,
  });
});

test('maps every dragon and preserves its complete typed payload', () => {
  const state = createInitialGameState();
  const dragon = state.ducks[0];

  const rows = buildRelationalGameRows('player-1', state);

  assert.equal(rows.dragons.length, state.ducks.length);
  assert.equal(rows.dragons[0].id, dragon.id);
  assert.equal(rows.dragons[0].player_id, 'player-1');
  assert.deepEqual(rows.dragons[0].payload, dragon);
});

test('maps grid and queued items into inventory quantities', () => {
  const state = createInitialGameState();
  state.grid = [
    { index: 0, locked: false, item: 'egg_1' },
    { index: 1, locked: false, item: 'egg_1' },
  ];
  state.eggQueue = ['egg_2', 'egg_2', 'chest'];

  const rows = buildRelationalGameRows('player-1', state);
  const quantities = new Map(rows.inventory.map((row) => [row.item_key, row.quantity]));

  assert.equal(quantities.get('egg_1'), 2);
  assert.equal(quantities.get('egg_2'), 2);
  assert.equal(quantities.get('chest'), 1);
});
