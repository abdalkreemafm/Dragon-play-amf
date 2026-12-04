import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialGameState } from '../src/data/gameData.ts';
import {
  createRelationalGameService,
  type RelationalGameRepository,
} from '../src/services/relationalGameRepository.ts';

function createFakeRepository() {
  const calls: string[] = [];
  let saved: Awaited<ReturnType<RelationalGameRepository['load']>> = null;
  const repository: RelationalGameRepository = {
    async load() {
      calls.push('load');
      return saved;
    },
    async upsertWallet(row) {
      calls.push(`wallet:${row.player_id}`);
    },
    async replaceDragons(playerId, rows) {
      calls.push(`dragons:${playerId}:${rows.length}`);
    },
    async replaceInventory(playerId, rows) {
      calls.push(`inventory:${playerId}:${rows.length}`);
    },
    async replacePlayerMissions(playerId, rows) {
      calls.push(`missions:${playerId}:${rows.length}`);
    },
  };
  return { repository, calls };
}

test('relational service saves wallet, dragons, and inventory as one core snapshot', async () => {
  const { repository, calls } = createFakeRepository();
  const service = createRelationalGameService(repository);
  const state = createInitialGameState();

  const result = await service.saveCore('player-1', state);

  assert.equal(result.kind, 'saved');
  assert.equal(calls[0], 'wallet:player-1');
  assert.equal(calls[1], `dragons:player-1:${state.ducks.length}`);
  assert.match(calls[2], /^inventory:player-1:\d+$/);
});

test('relational service loads only the authenticated player core rows', async () => {
  const { repository, calls } = createFakeRepository();
  const service = createRelationalGameService(repository);

  const result = await service.loadCore('player-1');

  assert.deepEqual(result, { kind: 'empty' });
  assert.deepEqual(calls, ['load']);
});

test('relational service replaces only the authenticated player mission progress', async () => {
  const { repository, calls } = createFakeRepository();
  const service = createRelationalGameService(repository);
  const state = createInitialGameState();

  const result = await service.saveMissions('player-1', state);

  assert.equal(result.kind, 'saved');
  assert.equal(calls[0], `missions:player-1:${state.dailyTasks.length}`);
});
