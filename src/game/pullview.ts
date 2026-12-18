import { PULL_LONG, PULL_SHORT, pullLabel, type PullShot } from './pull';

const SVG_NS = 'http://www.w3.org/2000/svg';
const POWER_COLORS = ['#5ab4ff', '#ffd23f', '#ff5a4f'] as const;
/** Trail width (px) at the finger and at its tail. */
const TRAIL_HEAD = 16;
const TRAIL_TAIL = 1.5;

/** Closed outline of a stroke along `points` whose width grows from `TRAIL_TAIL` at the first point to `TRAIL_HEAD` at the last. */
export function taperedPath(points: readonly { x: number; y: number }[]): string {
  if (points.length < 2) return '';
  const n = points.length;
  const left: string[] = [];
  const right: string[] = [];
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(n - 1, i + 1)]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const half = (TRAIL_TAIL + ((TRAIL_HEAD - TRAIL_TAIL) * i) / (n - 1)) / 2;
    const nx = (-(b.y - a.y) / len) * half;
    const ny = ((b.x - a.x) / len) * half;
    left.push(`${(p.x + nx).toFixed(1)} ${(p.y + ny).toFixed(1)}`);
    right.push(`${(p.x - nx).toFixed(1)} ${(p.y - ny).toFixed(1)}`);
  });
  return `M${left.join(' L')} L${right.reverse().join(' L')} Z`;
}

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** Colour of the arrow for a pull's power: blue slow, amber medium, red fast. */
export function powerColor(power: number): string {
  return POWER_COLORS[power < 0.45 ? 0 : power < 0.8 ? 1 : 2];
}

/**
 * The slingshot preview drawn while a finger pulls: an arrow from the press point in the pull direction,
 * dashed rings marking the low/mid/high lengths, a small arc whose height follows the pull length, and a label.
 */
export class PullView {
  private readonly root: SVGGElement;
  private readonly zones: SVGCircleElement[];
  private readonly shaft: SVGLineElement;
  private readonly head: SVGPathElement;
  private readonly arc: SVGPathElement;
  private readonly label: SVGTextElement;
  private readonly trail: SVGPathElement;
  private hideTimer = 0;

  constructor(private readonly svg: SVGSVGElement) {
    this.root = el('g', { class: 'pull-root' });
    this.zones = [PULL_SHORT, PULL_LONG, 1].map((_, i) => el('circle', { class: `pull-zone pull-zone-${i}` }));
    this.shaft = el('line', { class: 'pull-shaft' });
    this.head = el('path', { class: 'pull-head' });
    this.arc = el('path', { class: 'pull-arc' });
    this.label = el('text', { class: 'pull-label' });
    this.trail = el('path', { class: 'pull-trail', 'data-testid': 'pull-trail' });
    this.root.append(this.trail, ...this.zones, this.shaft, this.head, this.arc, this.label);
    this.svg.append(this.root);
    this.svg.dataset.active = 'false';
  }

  /** Draws the preview for a pull from (x0, y0) by (dx, dy) px; `radius` is a full pull. */
  show(x0: number, y0: number, dx: number, dy: number, radius: number, shot: PullShot, path: readonly { x: number; y: number }[] = []): void {
    window.clearTimeout(this.hideTimer);
    this.trail.setAttribute('d', taperedPath(path));
    const shares = [PULL_SHORT, PULL_LONG, 1];
    this.zones.forEach((c, i) => {
      c.setAttribute('cx', String(x0));
      c.setAttribute('cy', String(y0));
      c.setAttribute('r', String(radius * shares[i]!));
    });
    const len = Math.hypot(dx, dy) || 1;
    const shown = Math.min(len, radius);
    const ux = dx / len;
    const uy = dy / len;
    const tipX = x0 + ux * shown;
    const tipY = y0 + uy * shown;
    const color = powerColor(shot.power);
    const width = 5 + shot.power * 7;
    this.shaft.setAttribute('x1', String(x0));
    this.shaft.setAttribute('y1', String(y0));
    this.shaft.setAttribute('x2', String(tipX));
    this.shaft.setAttribute('y2', String(tipY));
    this.shaft.setAttribute('stroke', color);
    this.shaft.setAttribute('stroke-width', String(width));
    const hs = 14 + shot.power * 10;
    const px = -uy;
    const py = ux;
    this.head.setAttribute('d', `M${tipX + ux * hs} ${tipY + uy * hs} L${tipX + px * hs * 0.7} ${tipY + py * hs * 0.7} L${tipX - px * hs * 0.7} ${tipY - py * hs * 0.7} Z`);
    this.head.setAttribute('fill', color);
    // Arc glyph beside the press point: a flight curve whose peak follows the pull length.
    const ax = x0 + (dx <= 0 ? 34 : -94);
    const ay = y0 + 46;
    const peak = 10 + shot.length * 46;
    this.arc.setAttribute('d', `M${ax} ${ay} Q${ax + 30} ${ay - peak * 2} ${ax + 60} ${ay}`);
    this.arc.setAttribute('stroke', color);
    this.label.setAttribute('x', String(tipX));
    this.label.setAttribute('y', String(tipY + (uy > 0 ? 40 : -26)));
    this.label.textContent = pullLabel(shot);
    this.svg.dataset.active = 'true';
    this.svg.dataset.shot = shot.key;
    this.svg.dataset.height = shot.height;
    this.svg.dataset.pace = shot.pace;
    this.root.classList.remove('released');
  }

  /** Fades the preview out; `fired` keeps it a moment longer to show what was played. */
  hide(fired: boolean): void {
    window.clearTimeout(this.hideTimer);
    if (!fired) {
      this.svg.dataset.active = 'false';
      return;
    }
    this.root.classList.add('released');
    this.hideTimer = window.setTimeout(() => {
      this.svg.dataset.active = 'false';
      this.root.classList.remove('released');
    }, 260);
  }
}
