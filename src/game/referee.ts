import type { Decision, Side, SimEvent } from '../sim/types';

export interface CallCard {
  readonly title: string;
  readonly detail: string;
  readonly tone: 'let' | 'stroke' | 'noLet' | 'out';
}

const WALL_TEXT: Record<Extract<SimEvent, { type: 'out' }>['wall'], string> = {
  front: '前牆出界線',
  left: '左側牆出界線',
  right: '右側牆出界線',
  back: '後牆出界線',
  ceiling: '天花板',
};

/** Referee card for a ball that touched an out line, worded from the viewer's side. */
export function outCard(e: Extract<SimEvent, { type: 'out' }>, viewer: Side): CallCard {
  const hitter = who(e.side, viewer);
  return { tone: 'out', title: 'Out 出界', detail: `${hitter}的球碰到${WALL_TEXT[e.wall]}，${hitter}失分` };
}

/** Referee card for a ball that touched the tin; `loser` hit it. */
export function tinCard(loser: Side, viewer: Side): CallCard {
  const hitter = who(loser, viewer);
  return { tone: 'out', title: 'Down 打到 tin', detail: `${hitter}的球碰到前牆下方的 tin，${hitter}失分` };
}

function who(side: Side, viewer: Side): string {
  return side === viewer ? '你' : '對手';
}

/** Referee card text for a decision, worded from the viewer's side. */
export function callCard(d: Decision, viewer: Side): CallCard {
  const striker = who(d.striker, viewer);
  const blocker = who(d.striker === 0 ? 1 : 0, viewer);
  switch (d.reason) {
    case 'blockedPath':
      return { tone: 'let', title: 'Let 重打', detail: `${blocker}擋住${striker}到球的路線，這分重打` };
    case 'swingSpace':
      return { tone: 'let', title: 'Let 重打', detail: `${blocker}太靠近，${striker}沒有揮拍空間，這分重打` };
    case 'onShotLine':
      return { tone: 'stroke', title: 'Stroke 判得分', detail: `${blocker}站在${striker}的擊球路線上，${striker}得分` };
    case 'cleared':
      return { tone: 'noLet', title: 'No let 繼續', detail: `${blocker}已盡力讓開，比賽繼續` };
    case 'unreachable':
      return { tone: 'noLet', title: 'No let 不重打', detail: `${striker}本來就救不到這球，不重打` };
  }
}
