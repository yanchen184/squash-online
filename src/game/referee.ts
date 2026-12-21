import { tr } from '../i18n';
import type { Decision, Side, SimEvent } from '../sim/types';

export interface CallCard {
  readonly title: string;
  readonly detail: string;
  readonly tone: 'let' | 'stroke' | 'noLet' | 'out';
}

const WALL_TEXT: Record<Extract<SimEvent, { type: 'out' }>['wall'], string> = {
  front: tr('前牆出界線'),
  left: tr('左側牆出界線'),
  right: tr('右側牆出界線'),
  back: tr('後牆出界線'),
  ceiling: tr('天花板'),
};

/** Referee card for a ball that touched an out line, worded from the viewer's side. */
export function outCard(e: Extract<SimEvent, { type: 'out' }>, viewer: Side): CallCard {
  const hitter = who(e.side, viewer);
  return { tone: 'out', title: tr('Out 出界'), detail: tr('{0}的球碰到{1}，{0}失分', hitter, WALL_TEXT[e.wall]) };
}

/** Referee card for a ball that touched the tin; `loser` hit it. */
export function tinCard(loser: Side, viewer: Side): CallCard {
  const hitter = who(loser, viewer);
  return { tone: 'out', title: tr('Down 打到 tin'), detail: tr('{0}的球碰到前牆下方的 tin，{0}失分', hitter) };
}

function who(side: Side, viewer: Side): string {
  return side === viewer ? tr('你') : tr('對手');
}

/** Referee card text for a decision, worded from the viewer's side. */
export function callCard(d: Decision, viewer: Side): CallCard {
  const striker = who(d.striker, viewer);
  const blocker = who(d.striker === 0 ? 1 : 0, viewer);
  switch (d.reason) {
    case 'blockedPath':
      return { tone: 'let', title: tr('Let 重打'), detail: tr('{0}擋住{1}到球的路線，這分重打', blocker, striker) };
    case 'swingSpace':
      return { tone: 'let', title: tr('Let 重打'), detail: tr('{0}太靠近，{1}沒有揮拍空間，這分重打', blocker, striker) };
    case 'onShotLine':
      return { tone: 'stroke', title: tr('Stroke 判得分'), detail: tr('{0}站在{1}的擊球路線上，{1}得分', blocker, striker) };
    case 'cleared':
      return { tone: 'noLet', title: tr('No let 繼續'), detail: tr('{0}已盡力讓開，比賽繼續', blocker) };
    case 'unreachable':
      return { tone: 'noLet', title: tr('No let 不重打'), detail: tr('{0}本來就救不到這球，不重打', striker) };
  }
}
