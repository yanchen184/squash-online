import { EN } from './en';
import { currentLang, setLang, type Lang } from './index';

/** 設定介面語言並同步 `<html lang>` */
export function applyLang(next: Lang): void {
  setLang(next);
  document.documentElement.lang = next === 'zh' ? 'zh-Hant' : 'en';
}

const ATTRS = ['aria-label', 'placeholder', 'title', 'alt'] as const;

/** 把 root 底下的文字節點與 aria-label 等屬性換成目前語言；中文模式不動 */
export function localizeDom(root: ParentNode): void {
  if (currentLang() === 'zh') return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const raw = node.nodeValue ?? '';
    const key = raw.trim();
    const en = key ? EN[key] : undefined;
    if (en !== undefined) node.nodeValue = raw.replace(key, en);
  }
  const elements = root instanceof Element ? [root, ...root.querySelectorAll('*')] : [...root.querySelectorAll('*')];
  for (const el of elements) {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      const en = v ? EN[v] : undefined;
      if (en !== undefined) el.setAttribute(a, en);
    }
  }
}
