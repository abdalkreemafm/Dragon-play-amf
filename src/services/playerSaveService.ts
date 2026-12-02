import type { SupabaseClient } from '@supabase/supabase-js';
import type { GameState } from '../types/game';
import { getSupabaseBrowserClient } from './supabaseClient.ts';

export type PlayerSaveUnavailableReason = 'NO_PLAYER' | 'NO_CLIENT';

export type PlayerSaveLoadResult =
  | { kind: 'unavailable'; reason: PlayerSaveUnavailableReason }
  | { kind: 'empty' }
  | { kind: 'found'; gameState: GameState; stateVersion: number };

export type PlayerSaveResult =
  | { kind: 'unavailable'; reason: PlayerSaveUnavailableReason }
  | { kind: 'saved'; stateVersion: number }
  | { kind: 'conflict'; gameState: GameState | null; stateVersion: number | null };

export interface PlayerSaveRepository {
  get: (playerId: string) => Promise<{ gameState: GameState; stateVersion: number } | null>;
  insert: (playerId: string, gameState: GameState) => Promise<{ stateVersion: number }>;
  updateIfVersion: (
    playerId: string,
    gameState: GameState,
    expectedVersion: number
  ) => Promise<
    | { kind: 'saved'; stateVersion: number }
    | { kind: 'conflict'; gameState: GameState | null; stateVersion: number | null }
  >;
}

interface PlayerSaveServiceOptions {
  available?: boolean;
}

export function createPlayerSaveService(
  repository: PlayerSaveRepository,
  options: PlayerSaveServiceOptions = {}
) {
  const available = options.available ?? true;

  return {
    async load(playerId: string | null): Promise<PlayerSaveLoadResult> {
      if (!available) return { kind: 'unavailable', reason: 'NO_CLIENT' };
      if (!playerId) return { kind: 'unavailable', reason: 'NO_PLAYER' };
      const row = await repository.get(playerId);
      return row ? { kind: 'found', ...row } : { kind: 'empty' };
    },

    async save(
      playerId: string | null,
      gameState: GameState,
      currentVersion: number | null
    ): Promise<PlayerSaveResult> {
      if (!available) return { kind: 'unavailable', reason: 'NO_CLIENT' };
      if (!playerId) return { kind: 'unavailable', reason: 'NO_PLAYER' };
      if (currentVersion === null) {
        return { kind: 'saved', ...(await repository.insert(playerId, gameState)) };
      }
      return repository.updateIfVersion(playerId, gameState, currentVersion);
    },
  };
}

type PlayerSaveRow = {
  game_state: GameState;
  state_version: number;
};

function createSupabaseRepository(client: SupabaseClient): PlayerSaveRepository {
  return {
    async get(playerId) {
      const { data, error } = await client
        .from('player_saves')
        .select('game_state,state_version')
        .eq('player_id', playerId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const row = data as PlayerSaveRow;
      return { gameState: row.game_state, stateVersion: row.state_version };
    },

    async insert(playerId, gameState) {
      const { data, error } = await client
        .from('player_saves')
        .insert({ player_id: playerId, game_state: gameState, state_version: 1 })
        .select('state_version')
        .single();
      if (error) throw error;
      return { stateVersion: (data as { state_version: number }).state_version };
    },

    async updateIfVersion(playerId, gameState, expectedVersion) {
      const nextVersion = expectedVersion + 1;
      const { data, error } = await client
        .from('player_saves')
        .update({ game_state: gameState, state_version: nextVersion })
        .eq('player_id', playerId)
        .eq('state_version', expectedVersion)
        .select('state_version')
        .maybeSingle();
      if (error) throw error;
      if (data) return { kind: 'saved', stateVersion: (data as { state_version: number }).state_version };

      const current = await this.get(playerId);
      return current
        ? { kind: 'conflict', ...current }
        : { kind: 'conflict', gameState: null, stateVersion: null };
    },
  };
}

export function getPlayerSaveService() {
  const client = getSupabaseBrowserClient();
  return client
    ? createPlayerSaveService(createSupabaseRepository(client))
    : createPlayerSaveService(createUnavailableRepository(), { available: false });
}

function createUnavailableRepository(): PlayerSaveRepository {
  const unavailable = async (): Promise<never> => {
    throw new Error('Supabase client unavailable');
  };
  return {
    get: unavailable,
    insert: unavailable,
    updateIfVersion: unavailable,
  };
}
