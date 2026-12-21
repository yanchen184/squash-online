import { tr } from '../i18n';
import { isRacketUnlocked, nextRacketGoal, RACKETS, racketOf, type Racket, type RacketGoal, type RacketId } from './rackets';
import { stageById, tourOf } from './tour';

const art = import.meta.glob('../../assets/rackets/*.webp', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

function racketArt(id: RacketId): string | null {
  return art[`../../assets/rackets/${id}.webp`] ?? null;
}

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function racketImage(r: Racket): HTMLElement {
  const url = racketArt(r.id);
  if (!url) return el('span', 'racket-art');
  const img = el('img', 'racket-art');
  img.src = url;
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  return img;
}

/** How to unlock a skin, as short text for a card. */
export function unlockText(r: Racket): string {
  const u = r.unlock;
  if (!u) return '';
  if (u.kind === 'stars') return tr('★ {0} 解鎖', u.stars);
  const stage = stageById(u.stage)!;
  const tour = tourOf(stage);
  return tr('贏下{0} 第 {1} 站', tr(tour.name), tour.stages.indexOf(stage) + 1);
}

function goalText(g: RacketGoal): string {
  return g.stage ? unlockText(g.racket) : tr('再拿 {0} 顆星', g.starsLeft);
}

/** Racket skin row on the character sheet (CrazyGames build only). */
export class RacketShelf {
  private cards: HTMLButtonElement[] = [];

  constructor(root: HTMLElement, private readonly onPick: (id: RacketId) => void) {
    root.hidden = false;
    const grid = el('div', 'racket-grid');
    grid.setAttribute('role', 'radiogroup');
    grid.setAttribute('aria-label', tr('球拍'));
    root.replaceChildren(el('h3', '', tr('球拍')), grid);
    this.cards = RACKETS.map((r) => {
      const b = el('button', 'racket-card');
      b.type = 'button';
      b.dataset.racket = r.id;
      b.setAttribute('role', 'radio');
      b.style.setProperty('--trail', hex(r.trail));
      b.append(racketImage(r), el('strong', '', tr(r.name)), el('small', ''));
      b.addEventListener('click', () => {
        if (b.getAttribute('aria-disabled') !== 'true') this.onPick(r.id);
      });
      b.addEventListener('keydown', (e) => this.move(e, r.id));
      grid.append(b);
      return b;
    });
  }

  render(stars: Readonly<Record<string, number>>, equipped: RacketId): void {
    RACKETS.forEach((r, i) => {
      const b = this.cards[i]!;
      const open = isRacketUnlocked(r, stars);
      const on = r.id === equipped;
      b.setAttribute('aria-checked', String(on));
      b.setAttribute('aria-disabled', String(!open));
      b.tabIndex = on ? 0 : -1;
      b.dataset.locked = String(!open);
      b.querySelector('small')!.textContent = open ? (on ? tr('使用中') : '') : unlockText(r);
    });
  }

  private move(e: KeyboardEvent, from: RacketId): void {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = RACKETS.findIndex((r) => r.id === from);
    const next = this.cards[(i + step + this.cards.length) % this.cards.length]!;
    next.focus();
  }
}

/** Result-sheet card: what was just unlocked, or the next skin and how far away it is. */
export function racketTeaser(stars: Readonly<Record<string, number>>, justUnlocked: readonly RacketId[]): HTMLElement | null {
  const fresh = justUnlocked.at(-1);
  const goal = nextRacketGoal(stars);
  const r = fresh ? racketOf(fresh) : goal?.racket;
  if (!r) return null;
  const box = el('div', 'racket-teaser');
  box.dataset.testid = 'racket-teaser';
  box.dataset.state = fresh ? 'new' : 'next';
  box.style.setProperty('--trail', hex(r.trail));
  const text = el('div', 'racket-teaser-text');
  text.append(el('small', '', fresh ? tr('新球拍！到選角畫面換上') : tr('下一把球拍')), el('strong', '', tr(r.name)));
  if (!fresh && goal) text.append(el('span', '', goalText(goal)));
  box.append(racketImage(r), text);
  return box;
}
