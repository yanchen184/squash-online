import { FALLBACK_SPRITE, PLAYER_TABLES, assetUrl, hasSprite } from '../art/assets';
import { CHARACTERS, type CharacterId, type CharacterParams } from '../game/characters';

export interface AvatarFrame {
  url: string;
  sheetWidth: number;
  sheetHeight: number;
  x: number;
  y: number;
  cellWidth: number;
  cellHeight: number;
  /** true = 這位角色還沒交幀表，用替代幀表的剪影 */
  silhouette: boolean;
}

/** 選角頭像：idle 正面第 0 幀；缺圖時取替代幀表同一幀當剪影 */
export function avatarFrame(id: CharacterId): AvatarFrame {
  const silhouette = !hasSprite(id);
  const table = PLAYER_TABLES[silhouette ? FALLBACK_SPRITE : id]!;
  const idle = table.states.idle;
  const rect = idle.rects.find((r) => r.facing === 'front' && r.index === 0) ?? idle.rects[0]!;
  return {
    url: assetUrl(idle.file),
    sheetWidth: idle.width,
    sheetHeight: idle.height,
    x: rect.x,
    y: rect.y,
    cellWidth: table.cellWidth,
    cellHeight: table.cellHeight,
    silhouette,
  };
}

function avatar(c: CharacterParams): HTMLElement {
  const f = avatarFrame(c.id);
  const el = document.createElement('span');
  el.className = 'avatar';
  el.dataset.silhouette = String(f.silhouette);
  el.setAttribute('aria-hidden', 'true');
  const vars: Record<string, string> = {
    '--url': `url("${f.url}")`,
    '--sheet-w': String(f.sheetWidth),
    '--sheet-h': String(f.sheetHeight),
    '--fx': String(f.x),
    '--fy': String(f.y),
    '--cell-w': String(f.cellWidth),
    '--cell-h': String(f.cellHeight),
  };
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
  return el;
}

function card(c: CharacterParams, testPrefix: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'pick-card';
  b.setAttribute('role', 'radio');
  b.dataset.character = c.id;
  b.setAttribute('data-testid', `${testPrefix}-${c.id}`);
  b.style.setProperty('--accent', c.color);
  const name = document.createElement('strong');
  name.textContent = c.name;
  const label = document.createElement('em');
  label.textContent = c.styleLabel;
  const blurb = document.createElement('small');
  blurb.textContent = c.blurb;
  b.append(avatar(c), name, label, blurb);
  return b;
}

/** 四位角色的選角卡片（radio group）；方向鍵可切換 */
export class CharacterPicker {
  private readonly cards: HTMLButtonElement[];
  private selected: CharacterId;
  private lockedIds: readonly CharacterId[] = [];

  /** testPrefix：卡片 data-testid 前綴，同頁有兩組選角時區分用 */
  constructor(
    private readonly root: HTMLElement,
    initial: CharacterId,
    private readonly onPick: (id: CharacterId) => void,
    testPrefix = 'pick',
  ) {
    root.setAttribute('role', 'radiogroup');
    root.classList.add('picker');
    this.cards = CHARACTERS.map((c) => card(c, testPrefix));
    root.replaceChildren(...this.cards);
    this.selected = initial;
    this.cards.forEach((b, i) => {
      b.addEventListener('click', () => this.choose(CHARACTERS[i]!.id));
      b.addEventListener('keydown', (e) => this.onKey(e, i));
    });
    this.render();
  }

  get value(): CharacterId {
    return this.selected;
  }

  set value(id: CharacterId) {
    this.selected = id;
    this.render();
  }

  set disabled(on: boolean) {
    this.root.dataset.disabled = String(on);
    for (const b of this.cards) b.disabled = on;
  }

  /** Locked characters cannot be picked and show a lock label. */
  set locked(ids: readonly CharacterId[]) {
    this.lockedIds = ids;
    this.cards.forEach((b, i) => {
      const on = ids.includes(CHARACTERS[i]!.id);
      b.disabled = on;
      b.dataset.locked = String(on);
    });
  }

  private choose(id: CharacterId): void {
    if (id === this.selected || this.lockedIds.includes(id)) return;
    this.selected = id;
    this.render();
    this.onPick(id);
  }

  private onKey(e: KeyboardEvent, i: number): void {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    const next = (i + step + this.cards.length) % this.cards.length;
    this.choose(CHARACTERS[next]!.id);
    this.cards[next]!.focus();
  }

  private render(): void {
    this.cards.forEach((b, i) => {
      const on = CHARACTERS[i]!.id === this.selected;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    });
  }
}
