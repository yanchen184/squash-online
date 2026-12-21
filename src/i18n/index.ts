import { EN } from './en';

/** 介面語言：正式站固定 zh；CrazyGames 版依 SDK 回報的語系，zh* 用中文，其他用英文 */
export type Lang = 'zh' | 'en';

let lang: Lang = 'zh';

export function setLang(next: Lang): void {
  lang = next;
}

export function currentLang(): Lang {
  return lang;
}

export function langFromLocale(locale: string | null | undefined): Lang {
  return /^zh/i.test(locale ?? '') ? 'zh' : 'en';
}

/**
 * 以中文原文為 key 取得目前語言的字串。`{0}`、`{1}`… 依序換成 args。
 * 英文字典沒有這個 key 時退回中文原文。
 */
export function tr(zh: string, ...args: readonly (string | number)[]): string {
  const text = lang === 'en' ? (EN[zh] ?? zh) : zh;
  return args.length === 0 ? text : text.replace(/\{(\d+)\}/g, (m, i: string) => {
    const v = args[Number(i)];
    return v === undefined ? m : String(v);
  });
}
