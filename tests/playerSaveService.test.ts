import test from 'node:test';
import assert from 'node:assert/strict';
import type { GameState } from '../src/types/game.ts';
import {
  createPlayerSaveService,
  type PlayerSaveRepository,
} from '../src/services/playerSaveService.ts';

const sampleState = { username: 'Tester' } as GameState;

function repository(overrides: Partial<PlayerSaveRepository> = {}): PlayerSaveRepository {
  return {
    get: async () => null,
    insert: async () => ({ stateVersion: 1 }),
    updateIfVersion: async () => ({ kind: 'saved', stateVersion: 2 }),
    ...overrides,
  };
}

test('load returns no cloud save when there is no authenticated player', async () => {
  const service = createPlayerSaveService(repository());

  const result = await service.load(null);

  assert.deepEqual(result, { kind: 'unavailable', reason: 'NO_PLAYER' });
});

test('load returns the current save and its optimistic version', async () => {
  const service = createPlayerSaveService(
    repository({ get: async () => ({ gameState: sampleState, stateVersion: 7 }) })
  );

  const result = await service.load('player-1');

  assert.deepEqual(result, {
    kind: 'found',
    gameState: sampleState,
    stateVersion: 7,
  });
});

test('save inserts the first save and advances the local version', async () => {
  let receivedPlayerId = '';
  let receivedState: GameState | null = null;
  const service = createPlayerSaveService(
    repository({
      insert: async (playerId, gameState) => {
        receivedPlayerId = playerId;
        receivedState = gameState;
        return { stateVersion: 1 };
      },
    })
  );

  const result = await service.save('player-1', sampleState, null);

  assert.deepEqual(result, { kind: 'saved', stateVersion: 1 });
  assert.equal(receivedPlayerId, 'player-1');
  assert.equal(receivedState, sampleState);
});

test('save rejects an outdated version without overwriting the newer cloud save', async () => {
  let updateCalled = false;
  const service = createPlayerSaveService(
    repository({
      updateIfVersion: async () => {
        updateCalled = true;
        return {
          kind: 'conflict',
          gameState: { ...sampleState, username: 'Newer device' },
          stateVersion: 9,
        };
      },
    })
  );

  const result = await service.save('player-1', sampleState, 8);

  assert.equal(updateCalled, true);
  assert.deepEqual(result, {
    kind: 'conflict',
    gameState: { ...sampleState, username: 'Newer device' },
    stateVersion: 9,
  });
});

test('save falls back cleanly when Supabase is unavailable', async () => {
  const service = createPlayerSaveService(repository(), { available: false });

  const result = await service.save('player-1', sampleState, null);

  assert.deepEqual(result, { kind: 'unavailable', reason: 'NO_CLIENT' });
});
