import { CHARACTERS, characterOf, type CharacterId } from '../game/characters';
import { SPREAD_CONTROL } from '../sim/accuracy';
import { STAMINA_STYLES, type StaminaStyle } from '../sim/stamina';
import type { PlayStyle } from '../sim/types';
import { avatarFrame } from './characterPicker';

export interface VersusSide {
  character: CharacterId;
  /** Player name, or the AI difficulty label. */
  name: string;
}

export interface VersusRow {
  label: string;
  values: [number, number];
  texts: [string, string];
  /** Bar length 0..1 per side, relative to the best value among all characters. */
  bars: [number, number];
  /** Side with the better value, or null on a tie. */
  better: 0 | 1 | null;
}

interface Attribute {
  label: string;
  of: (style: PlayStyle) => number;
  text: (v: number) => string;
  higherIsBetter: boolean;
}

const stamina = (key: keyof StaminaStyle) => (style: PlayStyle): number => STAMINA_STYLES[style][key];
const times = (v: number): string => `×${v.toFixed(2)}`;

const ATTRIBUTES: readonly Attribute[] = [
  { label: '步速', of: stamina('speed'), text: times, higherIsBetter: true },
  { label: '體力上限', of: stamina('max'), text: (v) => String(v), higherIsBetter: true },
  { label: '落點圈', of: (style) => SPREAD_CONTROL[style], text: times, higherIsBetter: false },
  { label: '體力回復', of: stamina('regen'), text: times, higherIsBetter: true },
  { label: '跑動耗體', of: stamina('runDrain'), text: times, higherIsBetter: false },
  { label: '重擊耗體', of: stamina('heavyHit'), text: times, higherIsBetter: false },
  { label: '輕擊耗體', of: stamina('lightHit'), text: times, higherIsBetter: false },
];

/** Attribute rows for two play styles, straight from the sim tables. */
export function versusRows(a: PlayStyle, b: PlayStyle): VersusRow[] {
  const styles = CHARACTERS.map((c) => c.style);
  return ATTRIBUTES.map((attr) => {
    const all = styles.map(attr.of);
    const best = attr.higherIsBetter ? Math.max(...all) : Math.min(...all);
    const bar = (v: number): number => (attr.higherIsBetter ? v / best : best / v);
    const va = attr.of(a);
    const vb = attr.of(b);
    const better = va === vb ? null : (va > vb) === attr.higherIsBetter ? 0 : 1;
    return { label: attr.label, values: [va, vb], texts: [attr.text(va), attr.text(vb)], bars: [bar(va), bar(vb)], better };
  });
}

function avatar(id: CharacterId): HTMLElement {
  const f = avatarFrame(id);
  const el = document.createElement('span');
  el.className = 'avatar';
  el.dataset.silhouette = String(f.silhouette);
  el.setAttribute('aria-hidden', 'true');
  const vars: Record<string, string> = {
    '--url': `url("${f.url}")`, '--sheet-w': String(f.sheetWidth), '--sheet-h': String(f.sheetHeight),
    '--fx': String(f.x), '--fy': String(f.y), '--cell-w': String(f.cellWidth), '--cell-h': String(f.cellHeight),
  };
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
  return el;
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function player(side: VersusSide, index: 0 | 1): HTMLElement {
  const c = characterOf(side.character);
  const el = node('div', `vs-player side-${index}`);
  el.style.setProperty('--accent', c.color);
  el.setAttribute('data-testid', `vs-player-${index}`);
  el.append(avatar(side.character), node('strong', 'vs-name', side.name), node('em', 'vs-char', `${c.name}・${c.styleLabel}`));
  return el;
}

function row(r: VersusRow): HTMLElement {
  const el = node('li', 'vs-row');
  el.setAttribute('data-testid', 'vs-row');
  const cell = (i: 0 | 1): HTMLElement => {
    const c = node('div', `vs-cell side-${i}`);
    if (r.better === i) c.dataset.better = 'true';
    const bar = node('i', 'vs-bar');
    const fill = node('b', '');
    fill.style.setProperty('--fill', r.bars[i].toFixed(3));
    bar.append(fill);
    c.append(node('span', 'vs-value', r.texts[i]), bar);
    return c;
  };
  el.append(cell(0), node('span', 'vs-label', r.label), cell(1));
  return el;
}

/** Full-screen versus card shown before a match: both players, attribute comparison and a countdown. */
export class VersusScreen {
  private timer = 0;
  private done: (() => void) | null = null;

  constructor(private readonly root: HTMLElement) {
    root.addEventListener('pointerdown', () => this.finish());
    root.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') this.finish();
    });
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  /** Shows the card for `seconds`; `onDone` runs once, on timeout or tap. */
  show(sides: readonly [VersusSide, VersusSide], seconds: number, onDone: () => void): void {
    this.clear();
    this.done = onDone;
    const rows = versusRows(characterOf(sides[0].character).style, characterOf(sides[1].character).style);
    const top = node('div', 'vs-top');
    top.append(player(sides[0], 0), node('span', 'vs-mark', 'VS'), player(sides[1], 1));
    const list = node('ol', 'vs-rows');
    list.append(...rows.map(row));
    const count = node('p', 'vs-count');
    count.setAttribute('data-testid', 'vs-count');
    count.setAttribute('aria-live', 'polite');
    const hint = node('small', 'vs-skip', '點一下畫面直接開始');
    this.root.style.setProperty('--c0', characterOf(sides[0].character).color);
    this.root.style.setProperty('--c1', characterOf(sides[1].character).color);
    this.root.replaceChildren(top, list, count, hint);
    this.root.hidden = false;
    this.root.focus({ preventScroll: true });
    const end = performance.now() + seconds * 1000;
    const tickDown = (): void => {
      const left = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      count.textContent = `比賽將在 ${left} 秒後開始…`;
      if (left <= 0) this.finish();
      else this.timer = window.setTimeout(tickDown, 200);
    };
    tickDown();
  }

  /** Hides the card without running the callback. */
  hide(): void {
    this.done = null;
    this.clear();
  }

  private finish(): void {
    const done = this.done;
    this.done = null;
    this.clear();
    done?.();
  }

  private clear(): void {
    window.clearTimeout(this.timer);
    this.root.hidden = true;
  }
}
