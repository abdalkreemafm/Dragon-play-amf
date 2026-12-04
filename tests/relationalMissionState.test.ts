import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialGameState } from '../src/data/gameData.ts';
import { buildRelationalMissionRows } from '../src/services/relationalMissionState.ts';

test('maps daily task definitions and player progress into relational mission rows', () => {
  const state = createInitialGameState();
  state.dailyTasks = [{
    id: 'feed-1',
    title: 'Feed dragons',
    progress: 3,
    target: 10,
    rewardStars: 5,
    rewardEnergy: 20,
    claimed: true,
    actionTab: 'DUCKS',
    actionLabel: 'Feed',
  }];

  const rows = buildRelationalMissionRows('player-1', state);

  assert.deepEqual(rows.missions, [{
    id: 'feed-1',
    title: 'Feed dragons',
    description: 'Feed',
    target: 10,
    reward: { stars: 5, corn: 20 },
    active: true,
  }]);
  assert.deepEqual(rows.playerMissions, [{
    player_id: 'player-1',
    mission_id: 'feed-1',
    progress: 3,
    claimed: true,
  }]);
});
