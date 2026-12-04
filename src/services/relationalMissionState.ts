import type { GameState } from '../types/game.ts';

export interface RelationalMissionRow {
  id: string;
  title: string;
  description: string;
  target: number;
  reward: { stars: number; corn: number };
  active: boolean;
}

export interface RelationalPlayerMissionRow {
  player_id: string;
  mission_id: string;
  progress: number;
  claimed: boolean;
}

export interface RelationalMissionRows {
  missions: RelationalMissionRow[];
  playerMissions: RelationalPlayerMissionRow[];
}

export function buildRelationalMissionRows(
  playerId: string,
  state: GameState,
): RelationalMissionRows {
  return {
    missions: state.dailyTasks.map((task) => ({
      id: task.id,
      title: task.title,
      description: task.actionLabel,
      target: task.target,
      reward: { stars: task.rewardStars, corn: task.rewardEnergy },
      active: true,
    })),
    playerMissions: state.dailyTasks.map((task) => ({
      player_id: playerId,
      mission_id: task.id,
      progress: task.progress,
      claimed: task.claimed,
    })),
  };
}
