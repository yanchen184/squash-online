import { characterOf, type CharacterId, CHARACTER_IDS } from '../game/characters';
import { timingOf } from '../game/feel';
import type { MatchStats } from '../game/stats';
import { WEATHER_IDS, type WeatherChoice, type WeatherId } from '../game/weather';
import { tr } from '../i18n';
import { AdPolicy } from '../platform/adpolicy';
import { platform } from '../platform';
import type { SwingLook } from '../render/scene';
import type { MatchState, SimEvent } from '../sim/types';
import { DAILY_GOALS, dayKey, type MatchFacts } from './daily';
import {
  addXp, applyMatch, courtsAt, equipRacket, isStageOpen, levelOf, lockedCharacters, MAX_STARS, nextStage,
  parseProgress, type Progress, PROGRESS_KEY, totalStars, weathersAt,
} from './progress';
import { RacketShelf, racketTeaser } from './racketUi';
import { racketOf } from './rackets';
import { opponentFor, type Stage, starsFor, TOURS, tourOf } from './tour';

/** What the career layer needs from the game shell. */
export interface CareerHost {
  show(sheet: string | null): void;
  /** Stops or resumes the simulation and input without showing the pause sheet. */
  hold(on: boolean): void;
  playStage(stage: Stage, opponent: CharacterId): void;
  /** Puts the running match back to an earlier state. */
  rewind(state: MatchState): void;
  setLockedCharacters(locked: readonly CharacterId[]): void;
  character(): CharacterId;
  setCharacter(c: CharacterId): void;
  sfxMuted(on: boolean): void;
  /** The player's racket skin on court: swing trail and hit flash. */
  setSwingLook(look: SwingLook): void;
}

const $ = <T extends HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`missing element ${sel}`);
  return el;
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

const starText = (n: number): string => '★'.repeat(n) + '☆'.repeat(3 - n);

/** CrazyGames build: tour, levels, daily goals and the ad moments around them. */
export class Career {
  private progress: Progress;
  private readonly ads = new AdPolicy(performance.now());
  private stage: Stage | null = null;
  private perfect = 0;
  private servePoint: MatchState | null = null;
  private lastReward = 0;
  private readonly shelf: RacketShelf;

  constructor(private readonly host: CareerHost) {
    this.progress = parseProgress(platform().storage?.getItem(PROGRESS_KEY) ?? null, dayKey(new Date()));
    $('#online-btn').hidden = true;
    $('[data-testid="vs-ai"]').classList.remove('primary');
    $('#career').hidden = false;
    $('#career-play').addEventListener('click', () => this.play(nextStage(this.progress)));
    $('#replay-yes').addEventListener('click', () => void this.replay());
    $('#replay-no').addEventListener('click', () => this.closeReplay());
    $('#double-xp').addEventListener('click', () => void this.doubleXp());
    $('#cg-hint-skip').addEventListener('click', () => this.hideHint());
    if (lockedCharacters(this.progress).includes(host.character())) host.setCharacter('dada');
    this.shelf = new RacketShelf($('#racket-pick'), (id) => {
      this.progress = equipRacket(this.progress, id);
      this.save();
      this.applyRacket();
    });
    this.applyRacket();
    this.save();
    this.render();
  }

  /** Quick-match weather limited to the weathers the player has unlocked. */
  weather(choice: WeatherChoice): WeatherId {
    const open = weathersAt(levelOf(this.progress.xp).level);
    if (choice !== 'random' && open.includes(choice)) return choice;
    return open[Math.floor(Math.random() * open.length)] ?? 'clear';
  }

  /** Called when any offline match starts; `stage` is null for quick matches. */
  matchStarted(stage: Stage | null): void {
    this.stage = stage;
    this.perfect = 0;
    this.servePoint = null;
    this.ads.newMatch();
    if (!this.progress.hintSeen) $('#cg-hint').hidden = false;
  }

  /** Per-frame events from a running offline match. */
  frame(events: readonly SimEvent[], state: MatchState): void {
    if (state.phase === 'serve') this.servePoint = state;
    for (const e of events) {
      if (e.type === 'hit' && e.side === 0) {
        if (timingOf(e.offset, e.window) === 'perfect') this.perfect += 1;
        if (e.shot !== 'serve' && !$('#cg-hint').hidden) this.hideHint();
      }
      if (e.type === 'game' && e.winner === 1) this.offerReplay();
    }
  }

  /** Adds career rows to the result sheet. Returns the stage that was played, if any. */
  finish(s: MatchState, stats: MatchStats): void {
    const won = s.score.winner === 0;
    const stage = this.stage;
    const stars = stage ? starsFor(won, s.score.games, s.score.points) : 0;
    const facts: MatchFacts = { won, perfect: this.perfect, longest: stats.longest, kills: stats.shots[0].kill, stars };
    const before = levelOf(this.progress.xp).level;
    const reward = applyMatch(this.progress, facts, stage);
    this.progress = reward.progress;
    this.lastReward = reward.xp;
    this.save();
    this.stage = null;
    const box = $('#result-career');
    const lines: string[] = [];
    if (stage) lines.push(tr('{0} 第 {1} 站　{2}', tr(tourOf(stage).name), tourOf(stage).stages.indexOf(stage) + 1, starText(stars)));
    if (stage) lines.push(tr('總星數 ★ {0}／{1}', totalStars(this.progress), MAX_STARS));
    lines.push(tr('+{0} 經驗', reward.xp));
    if (reward.levelUp) lines.push(tr('升到 {0} 級！', levelOf(this.progress.xp).level));
    for (const c of reward.unlocked) lines.push(tr('解鎖角色：{0}', characterOf(c).name));
    for (const r of reward.rackets) lines.push(tr('解鎖球拍：{0}', tr(racketOf(r).name)));
    for (const id of reward.completedGoals) lines.push(tr('每日目標完成：{0}', tr(DAILY_GOALS[id].label, DAILY_GOALS[id].target)));
    const teaser = racketTeaser(this.progress.stars, reward.rackets);
    box.replaceChildren(...lines.map((t) => el('p', '', t)), ...(teaser ? [teaser] : []));
    box.hidden = false;
    const next = $<HTMLButtonElement>('#next-stage');
    next.hidden = !stage;
    next.textContent = won ? tr('下一站') : tr('再挑戰');
    $('#rematch').hidden = stage !== null;
    $('#double-xp').hidden = !(won && platform().adsAvailable && this.ads.canOffer('double', performance.now()));
    if (reward.levelUp || reward.unlocked.length > 0 || reward.rackets.length > 0 || (stage && won && levelOf(this.progress.xp).level > before)) platform().happytime();
    this.render();
  }

  /** Leaving the result sheet: a midgame ad when the 3-minute gap has passed, then `then`. */
  async leaveResult(then: () => void): Promise<void> {
    $('#result-career').hidden = true;
    $('#double-xp').hidden = true;
    $('#next-stage').hidden = true;
    $('#rematch').hidden = false;
    if (this.ads.canMidgame(performance.now())) {
      const shown = await platform().midgame(this.adHooks());
      if (shown) this.ads.adShown(performance.now());
    }
    then();
  }

  /** The stage the result sheet's Next button opens: the next unbeaten stage, or this one again after a loss. */
  next(): void {
    this.play(nextStage(this.progress));
  }

  play(stage: Stage): void {
    if (!isStageOpen(this.progress, stage)) return;
    const roster = CHARACTER_IDS.filter((c) => c !== this.host.character());
    this.host.playStage(stage, opponentFor(stage, this.host.character(), roster));
  }

  private adHooks(): { onPause: () => void; onResume: () => void } {
    return { onPause: () => this.host.sfxMuted(true), onResume: () => this.host.sfxMuted(platform().muted) };
  }

  private offerReplay(): void {
    if (!platform().adsAvailable || !this.servePoint || !this.ads.canOffer('replay', performance.now())) return;
    this.ads.markOffered('replay');
    this.host.hold(true);
    this.host.show('replay');
  }

  private async replay(): Promise<void> {
    const point = this.servePoint;
    $<HTMLButtonElement>('#replay-yes').disabled = true;
    const shown = await platform().rewarded(this.adHooks());
    $<HTMLButtonElement>('#replay-yes').disabled = false;
    if (shown) {
      this.ads.adShown(performance.now());
      if (point) this.host.rewind(point);
    }
    this.closeReplay();
  }

  private closeReplay(): void {
    this.host.show(null);
    this.host.hold(false);
  }

  private async doubleXp(): Promise<void> {
    const btn = $<HTMLButtonElement>('#double-xp');
    btn.disabled = true;
    this.ads.markOffered('double');
    const shown = await platform().rewarded(this.adHooks());
    btn.disabled = false;
    btn.hidden = true;
    if (!shown) return;
    this.ads.adShown(performance.now());
    this.progress = addXp(this.progress, this.lastReward);
    this.save();
    $('#result-career').append(el('p', '', tr('經驗加倍 +{0}', this.lastReward)));
    platform().happytime();
    this.render();
  }

  private hideHint(): void {
    $('#cg-hint').hidden = true;
    if (this.progress.hintSeen) return;
    this.progress = { ...this.progress, hintSeen: true };
    this.save();
  }

  private applyRacket(): void {
    this.host.setSwingLook(racketOf(this.progress.racket));
    this.shelf.render(this.progress.stars, this.progress.racket);
  }

  private save(): void {
    platform().storage?.setItem(PROGRESS_KEY, JSON.stringify(this.progress));
  }

  render(): void {
    const p = this.progress;
    const lv = levelOf(p.xp);
    $('#career-level').textContent = tr('等級 {0}', lv.level);
    $('#career-xp').textContent = tr('{0}／{1} 經驗', lv.into, lv.need);
    $('#career-bar').style.transform = `scaleX(${lv.into / lv.need})`;
    $('#career-stars').textContent = tr('★ {0}／{1}', totalStars(p), MAX_STARS);
    $('#career-streak').textContent = tr('連續 {0} 天', p.streak);
    this.shelf.render(p.stars, p.racket);
    const stage = nextStage(p);
    const tour = tourOf(stage);
    $('#career-play').textContent = tr('開打：{0} {1}／{2}', tr(tour.name), tour.stages.indexOf(stage) + 1, tour.stages.length);
    $('#career-daily').replaceChildren(...p.daily.goals.map((id) => {
      const g = DAILY_GOALS[id];
      const n = p.daily.counts[id] ?? 0;
      const li = el('li', n >= g.target ? 'done' : '', `${tr(g.label, g.target)}  ${n}/${g.target}`);
      return li;
    }));
    this.renderTours();
    this.host.setLockedCharacters(lockedCharacters(p));
    const courts = courtsAt(lv.level);
    const weathers = weathersAt(lv.level);
    for (const o of Array.from($<HTMLSelectElement>('#set-court').options)) o.disabled = !courts.includes(o.value as never);
    for (const o of Array.from($<HTMLSelectElement>('#set-weather').options)) o.disabled = (WEATHER_IDS as readonly string[]).includes(o.value) && !weathers.includes(o.value as WeatherId);
  }

  private renderTours(): void {
    const p = this.progress;
    $('#tour-list').replaceChildren(...TOURS.map((tour) => {
      const box = el('div', 'tour');
      box.append(el('h3', '', tr(tour.name)));
      const row = el('div', 'tour-stages');
      tour.stages.forEach((stage, i) => {
        const open = isStageOpen(p, stage);
        const b = el('button', 'stage', '');
        b.type = 'button';
        b.disabled = !open;
        b.dataset.stage = stage.id;
        b.append(el('strong', '', String(i + 1)), el('span', '', open ? characterOf(stage.opponent).name : tr('未解鎖')), el('small', '', starText(p.stars[stage.id] ?? 0)));
        b.addEventListener('click', () => this.play(stage));
        row.append(b);
      });
      box.append(row);
      return box;
    }));
  }
}
