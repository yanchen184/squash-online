import type { CharacterId } from '../game/characters';
import type { CourtChoice } from '../game/settings';
import type { WeatherId } from '../game/weather';
import type { Difficulty } from '../sim/ai';

export interface Stage {
  readonly id: string;
  readonly opponent: CharacterId;
  readonly difficulty: Difficulty;
  readonly bestOf: 1 | 3;
  readonly court: CourtChoice;
  readonly weather: WeatherId;
  /** Character unlocked the first time this stage is won. */
  readonly unlocks?: CharacterId;
}

export interface Tour {
  readonly id: string;
  /** Chinese text; shown through tr(). */
  readonly name: string;
  readonly stages: readonly Stage[];
}

export const TOURS: readonly Tour[] = [
  {
    id: 'club',
    name: '俱樂部巡迴賽',
    stages: [
      { id: 'club-1', opponent: 'baobo', difficulty: 'easy', bestOf: 1, court: 'club', weather: 'clear' },
      { id: 'club-2', opponent: 'jimmy', difficulty: 'easy', bestOf: 1, court: 'club', weather: 'dusk', unlocks: 'baobo' },
      { id: 'club-3', opponent: 'xiaobai', difficulty: 'easy', bestOf: 1, court: 'club', weather: 'clear' },
      { id: 'club-4', opponent: 'baobo', difficulty: 'normal', bestOf: 1, court: 'club', weather: 'sakura', unlocks: 'jimmy' },
    ],
  },
  {
    id: 'city',
    name: '城市公開賽',
    stages: [
      { id: 'city-1', opponent: 'jimmy', difficulty: 'normal', bestOf: 1, court: 'club', weather: 'dusk' },
      { id: 'city-2', opponent: 'xiaobai', difficulty: 'normal', bestOf: 1, court: 'club', weather: 'night' },
      { id: 'city-3', opponent: 'baobo', difficulty: 'normal', bestOf: 1, court: 'glass', weather: 'snow' },
      { id: 'city-4', opponent: 'jimmy', difficulty: 'normal', bestOf: 3, court: 'glass', weather: 'night', unlocks: 'xiaobai' },
    ],
  },
  {
    id: 'glass',
    name: '玻璃館大師賽',
    stages: [
      { id: 'glass-1', opponent: 'xiaobai', difficulty: 'hard', bestOf: 1, court: 'glass', weather: 'clear' },
      { id: 'glass-2', opponent: 'baobo', difficulty: 'hard', bestOf: 3, court: 'glass', weather: 'aurora' },
      { id: 'glass-3', opponent: 'jimmy', difficulty: 'hard', bestOf: 3, court: 'glass', weather: 'snow' },
      { id: 'glass-4', opponent: 'dada', difficulty: 'hard', bestOf: 3, court: 'glass', weather: 'aurora' },
    ],
  },
];

export const ALL_STAGES: readonly Stage[] = TOURS.flatMap((t) => t.stages);

export function stageById(id: string): Stage | null {
  return ALL_STAGES.find((s) => s.id === id) ?? null;
}

export function tourOf(stage: Stage): Tour {
  const tour = TOURS.find((t) => t.stages.includes(stage));
  if (!tour) throw new Error(`stage ${stage.id} has no tour`);
  return tour;
}

/** The opponent the player meets: a different character when the stage opponent is the player's own. */
export function opponentFor(stage: Stage, player: CharacterId, roster: readonly CharacterId[]): CharacterId {
  if (stage.opponent !== player) return stage.opponent;
  return roster.find((c) => c !== player) ?? stage.opponent;
}

/**
 * 1 star for a win, 2 when no game is dropped and the opponent ends the last game on 7 or fewer,
 * 3 when that last game ends with the opponent on 3 or fewer.
 */
export function starsFor(won: boolean, games: readonly [number, number], points: readonly [number, number]): 0 | 1 | 2 | 3 {
  if (!won) return 0;
  if (games[1] > 0) return 1;
  if (points[1] <= 3) return 3;
  return points[1] <= 7 ? 2 : 1;
}
