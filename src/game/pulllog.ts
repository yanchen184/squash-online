import type { Spot } from './steer';

/** One released pull and what came of it. Kept only in this browser. */
export interface PullRecord {
  /** Epoch ms of the release. */
  readonly at: number;
  readonly dx: number;
  readonly dy: number;
  /** Release speed, px per second. */
  readonly speed: number;
  readonly radius: number;
  readonly length: number;
  readonly power: number;
  /** Aim after snapping, degrees from straight up. */
  readonly angle: number;
  readonly snap: number;
  readonly key: string;
  readonly bits: number;
  /** Ticks the release waited for the ball (pre-pull buffer). */
  waited: number;
  /** 'perfect' | 'good' | 'loose' on contact, 'whiff' when the swing met nothing, 'dropped' when no swing came. */
  result: string;
  reach?: string;
  preview: Spot | null;
  landing?: Spot | null;
}

const STORE_KEY = 'wallrally.pulllog.v1';
const MAX_RECORDS = 500;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Rolling log of the last MAX_RECORDS pulls in localStorage, exportable as JSON. */
export class PullLog {
  private records: PullRecord[];

  constructor(private readonly persist = true) {
    this.records = persist ? PullLog.load() : [];
  }

  private static load(): PullRecord[] {
    try {
      const raw: unknown = JSON.parse(storage()?.getItem(STORE_KEY) ?? '[]');
      return Array.isArray(raw) ? (raw as PullRecord[]).slice(-MAX_RECORDS) : [];
    } catch {
      return [];
    }
  }

  add(r: PullRecord): void {
    this.records = [...this.records, r].slice(-MAX_RECORDS);
    this.save();
  }

  /** Call after mutating the last record's outcome fields. */
  save(): void {
    if (this.persist) storage()?.setItem(STORE_KEY, JSON.stringify(this.records));
  }

  all(): readonly PullRecord[] {
    return this.records;
  }

  clear(): void {
    this.records = [];
    storage()?.removeItem(STORE_KEY);
  }

  toJson(): string {
    return JSON.stringify({ version: 1, exported: new Date().toISOString(), records: this.records }, null, 1);
  }
}
