import { tr } from '../i18n';
import type { ShotType, Side, SimEvent, Variant } from '../sim/types';

/** The parts of a hit the callout reads. */
export type CalledHit = Pick<Extract<SimEvent, { type: 'hit' }>, 'side' | 'shot' | 'variant'>;

/** Text shouted for each shot; a serve is not called. */
const CALL_TEXT: Record<Exclude<ShotType, 'serve'>, string> = {
  drive: tr('抽球！'), cross: tr('抽球！'), drop: tr('短球！'), lob: tr('高球！'), kill: tr('殺球！'),
  boast: tr('反角！'), rboast: tr('逆反角！'), bwboast: tr('後牆！'), retrieve: tr('救球！'),
};
const VARIANT_TEXT: Record<Variant, string> = { slice: tr('切削！'), disguise: tr('假短球！'), smash: tr('跳殺！'), deception: tr('欺敵！') };

/** What a hit calls out: the text and whether it is a power shot (kill or smash). */
export interface ShotCall {
  readonly text: string;
  readonly heavy: boolean;
}

export function shotCall(shot: ShotType, variant: Variant | null): ShotCall | null {
  if (shot === 'serve') return null;
  const heavy = shot === 'kill' || variant === 'smash';
  return { text: variant ? VARIANT_TEXT[variant] : CALL_TEXT[shot], heavy };
}

/** How long (ms) a callout stays on screen; matches the CSS animation. */
const CALL_MS = 760;
const HEAVY_CALL_MS = 980;
/** Gap (px) kept between the callout and the screen edge. */
const EDGE_PX = 6;

/** The big shot name that pops up above the hitter; the viewer's own calls and the opponent's use different colours. */
export class ShotCallout {
  private timer = 0;

  constructor(private readonly el: HTMLElement) {}

  /** Shows the call for a hit at client pixel (x, y); returns the call, or null when nothing is shown. */
  show(e: CalledHit, viewer: Side, x: number, y: number): ShotCall | null {
    const call = shotCall(e.shot, e.variant);
    if (!call) return null;
    const el = this.el;
    el.textContent = call.text;
    el.dataset.side = e.side === viewer ? 'me' : 'opp';
    el.dataset.shot = e.variant ?? e.shot;
    el.dataset.heavy = String(call.heavy);
    el.hidden = false;
    el.classList.remove('pop');
    const half = el.offsetWidth / 2 + EDGE_PX;
    el.style.left = `${Math.round(Math.min(Math.max(x, half), window.innerWidth - half))}px`;
    el.style.top = `${Math.round(Math.max(y, el.offsetHeight + EDGE_PX))}px`;
    el.classList.add('pop');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { el.hidden = true; }, call.heavy ? HEAVY_CALL_MS : CALL_MS);
    return call;
  }

  /** Removes a callout that is still on screen. */
  clear(): void {
    window.clearTimeout(this.timer);
    this.el.classList.remove('pop');
    this.el.hidden = true;
  }
}
