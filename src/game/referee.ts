import type { Decision, Side } from '../sim/types';

export interface CallCard {
  readonly title: string;
  readonly detail: string;
  readonly tone: 'let' | 'stroke' | 'noLet';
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
