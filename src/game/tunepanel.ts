import type { PullLog } from './pulllog';
import { resetTune, saveTune, type PullTune } from './pulltune';

interface Slider {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  get(t: PullTune): number;
  set(t: PullTune, v: number): PullTune;
}

const field = (key: Exclude<keyof PullTune, 'snap'>, label: string, min: number, max: number, step: number): Slider => ({
  label, min, max, step,
  get: (t) => t[key],
  set: (t, v) => ({ ...t, [key]: v }),
});

const snapField = (d: 'easy' | 'normal' | 'hard', label: string): Slider => ({
  label, min: 0, max: 1, step: 0.05,
  get: (t) => t.snap[d],
  set: (t, v) => ({ ...t, snap: { ...t.snap, [d]: v } }),
});

const SLIDERS: readonly Slider[] = [
  field('deadPx', '死區 px', 0, 40, 1),
  field('lengthGamma', '距離曲線 γ', 0.4, 1.6, 0.05),
  field('midLength', '中高度門檻', 0.1, 0.8, 0.01),
  field('highLength', '高球門檻', 0.4, 1, 0.01),
  field('speedDead', '速度死區 R/s', 0, 3, 0.1),
  field('speedK', '速度曲線 k', 2, 14, 0.5),
  field('midPower', '中速門檻', 0.1, 0.8, 0.01),
  field('fastPower', '快速門檻', 0.3, 0.98, 0.01),
  field('snapDeg', '吸附範圍 °', 0, 25, 1),
  snapField('easy', '吸附強度・簡單'),
  snapField('normal', '吸附強度・普通'),
  snapField('hard', '吸附強度・困難'),
  field('bufferMs', '預拉緩衝 ms', 0, 300, 10),
];

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Developer panel (`?tune=1`): live sliders for the pull feel, saved to localStorage, plus the pull log export. */
export function mountTunePanel(initial: PullTune, onChange: (t: PullTune) => void, log: PullLog): HTMLElement {
  let tune = initial;
  const root = document.createElement('details');
  root.id = 'tune-panel';
  root.open = !window.matchMedia('(pointer: coarse)').matches;
  const summary = document.createElement('summary');
  summary.textContent = '手感調整';
  root.append(summary);
  const inputs: { s: Slider; input: HTMLInputElement; out: HTMLOutputElement }[] = [];
  for (const s of SLIDERS) {
    const row = document.createElement('label');
    const name = document.createElement('span');
    name.textContent = s.label;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(s.min);
    input.max = String(s.max);
    input.step = String(s.step);
    const out = document.createElement('output');
    input.addEventListener('input', () => {
      tune = s.set(tune, Number(input.value));
      out.textContent = input.value;
      saveTune(tune);
      onChange(tune);
    });
    row.append(name, input, out);
    root.append(row);
    inputs.push({ s, input, out });
  }
  const sync = (): void => {
    for (const { s, input, out } of inputs) {
      input.value = String(s.get(tune));
      out.textContent = input.value;
    }
  };
  const count = document.createElement('p');
  const refresh = (): void => {
    count.textContent = `擊球紀錄 ${log.all().length} 筆（只存在這台瀏覽器）`;
  };
  const button = (text: string, run: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', () => {
      run();
      refresh();
    });
    return b;
  };
  const actions = document.createElement('div');
  actions.append(
    button('重設', () => {
      tune = resetTune();
      sync();
      onChange(tune);
    }),
    button('匯出紀錄 JSON', () => download(`wallrally-pulls-${Date.now()}.json`, log.toJson())),
    button('清除紀錄', () => log.clear()),
  );
  root.append(count, actions);
  root.addEventListener('pointerdown', (e) => e.stopPropagation());
  root.addEventListener('toggle', refresh);
  setInterval(refresh, 2000);
  sync();
  refresh();
  document.body.append(root);
  return root;
}
