import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialGameState } from '../src/data/gameData.ts';
import { mergeGameStateSections, splitGameState } from '../src/services/relationalStateSections.ts';

test('splits GameState into eight independently persisted sections', () => {
  const state = createInitialGameState();
  const sections = splitGameState(state);

  assert.deepEqual(Object.keys(sections).sort(), [
    'alliance', 'competition', 'content', 'eggs', 'market', 'profile', 'settings', 'stats',
  ]);
  assert.equal((sections.profile.username as string), state.username);
  assert.deepEqual(sections.eggs.grid, state.grid);
  assert.deepEqual((sections.alliance.pack), state.pack);
});

test('merges persisted sections back into a base GameState', () => {
  const state = createInitialGameState();
  const merged = mergeGameStateSections(state, {
    profile: { username: 'Relational Player' },
    settings: { muted: true },
  });

  assert.equal(merged.username, 'Relational Player');
  assert.equal(merged.muted, true);
  assert.deepEqual(merged.grid, state.grid);
});
