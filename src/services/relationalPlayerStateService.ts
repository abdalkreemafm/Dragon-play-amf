import type { SupabaseClient } from '@supabase/supabase-js';
import type { GameState } from '../types/game.ts';
import { loadSavedState } from '../engine/storage.ts';
import { createRelationalGameService, createSupabaseRelationalRepository } from './relationalGameRepository.ts';
import {
  RELATIONAL_SECTIONS,
  mergeGameStateSections,
  splitGameState,
  type RelationalSectionData,
  type RelationalSectionKey,
  type RelationalSectionRow,
} from './relationalStateSections.ts';
import { getSupabaseBrowserClient } from './supabaseClient.ts';

export type RelationalStateLoadResult =
  | { kind: 'unavailable'; reason: 'NO_PLAYER' | 'NO_CLIENT' }
  | { kind: 'empty' }
  | { kind: 'found'; gameState: GameState; stateVersion: number };

export type RelationalStateSaveResult =
  | { kind: 'unavailable'; reason: 'NO_PLAYER' | 'NO_CLIENT' }
  | { kind: 'saved'; stateVersion: number }
  | { kind: 'conflict'; gameState: GameState | null; stateVersion: number | null };

interface SectionRepository {
  load: (playerId: string) => Promise<RelationalSectionRow[]>;
  replace: (playerId: string, rows: RelationalSectionRow[]) => Promise<void>;
}

function createSupabaseSectionRepository(client: SupabaseClient): SectionRepository {
  return {
    async load(playerId) {
      const { data, error } = await client
        .from('player_state_sections')
        .select('section_key,state_version,data')
        .eq('player_id', playerId);
      if (error) throw error;
      return (data ?? []) as RelationalSectionRow[];
    },
    async replace(playerId, rows) {
      const { error: deleteError } = await client
        .from('player_state_sections')
        .delete()
        .eq('player_id', playerId);
      if (deleteError) throw deleteError;
      if (!rows.length) return;
      const { error: insertError } = await client
        .from('player_state_sections')
        .insert(rows.map((row) => ({ ...row, player_id: playerId })));
      if (insertError) throw insertError;
    },
  };
}

export function createRelationalPlayerStateService(
  client: SupabaseClient,
  sections: SectionRepository = createSupabaseSectionRepository(client),
) {
  const core = createRelationalGameService(createSupabaseRelationalRepository(client));

  return {
    async load(playerId: string | null): Promise<RelationalStateLoadResult> {
      if (!playerId) return { kind: 'unavailable', reason: 'NO_PLAYER' };
      const [coreResult, sectionRows] = await Promise.all([
        core.loadCore(playerId),
        sections.load(playerId),
      ]);
      if (coreResult.kind === 'unavailable') return coreResult;
      if (coreResult.kind === 'empty') return { kind: 'empty' };
      if (coreResult.kind !== 'loaded') return { kind: 'empty' };

      const base = loadSavedState().state;
      const sectionData: Partial<Record<RelationalSectionKey, RelationalSectionData>> = {};
      for (const row of sectionRows) sectionData[row.section_key] = row.data;
      const merged = mergeGameStateSections(base, sectionData);
      merged.corn = coreResult.rows.wallet.corn;
      merged.stars = coreResult.rows.wallet.stars;
      merged.AMF = coreResult.rows.wallet.amf;
      merged.pack = { ...merged.pack, allianceCoins: coreResult.rows.wallet.alliance_coins };
      merged.stats = { ...merged.stats, medals: coreResult.rows.wallet.medals };
      merged.ducks = coreResult.rows.dragons.map((row) => row.payload);
      const stateVersion = Math.max(1, ...sectionRows.map((row) => row.state_version));
      return { kind: 'found', gameState: merged, stateVersion };
    },

    async save(playerId: string | null, state: GameState, currentVersion: number | null): Promise<RelationalStateSaveResult> {
      if (!playerId) return { kind: 'unavailable', reason: 'NO_PLAYER' };
      const version = (currentVersion ?? 0) + 1;
      const rows = splitGameState(state);
      await Promise.all([
        core.saveCore(playerId, state),
        core.saveMissions(playerId, state),
        sections.replace(playerId, RELATIONAL_SECTIONS.map((section_key) => ({
          section_key,
          state_version: version,
          data: rows[section_key],
        }))),
      ]);
      return { kind: 'saved', stateVersion: version };
    },
  };
}

export function getRelationalPlayerStateService() {
  const client = getSupabaseBrowserClient();
  return client ? createRelationalPlayerStateService(client) : null;
}
