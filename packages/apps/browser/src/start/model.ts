import { t, tn } from '@pyxis/app-sdk/words';
import { skyFor, type GeoPoint, type WallpaperMotion } from '@pyxis/app-sdk/wallpaper';
import type { AnimationMode } from '@pyxis/app-sdk';

/** What Vela tells its start page, and what the page works out from it. */
export interface Page { url: string; title: string }
export interface Tab extends Page { id: number; loading?: boolean; failed?: boolean; playing?: boolean; icon?: string }
export interface Visit extends Page { visitedAt: number }
export interface VelaState { tabs: Tab[]; bookmarks: Page[]; history: Visit[]; historyCount: number }

/** `window.pyxisStart` (geckos: gecko/patches/pyxis/browser/actors/PyxisStartChild.sys.mjs). */
export interface VelaBridge {
  /** The look when the page opened. */
  look?: Look;
  getLook(): Promise<Look>;
  getState(): Promise<VelaState>;
  switchToTab(id: number): Promise<boolean>;
  addBookmark(page: Page): Promise<{ added: boolean; reason?: 'exists' | 'address' }>;
  removeBookmark(url: string): Promise<unknown>;
  removeFromHistory(url: string): Promise<unknown>;
  clearHistory(): Promise<unknown>;
  onChange(cb: () => void): void;
}
declare global {
  interface Window { pyxisStart?: VelaBridge }
}

// What shows when Vela gives the page nothing: the bookmarks a new profile
// starts with (geckos: default-bookmarks.html).
/* eslint-disable pyxis/words -- names */
export const SITES: Page[] = [
  { title: 'DuckDuckGo', url: 'https://duckduckgo.com/' },
  { title: 'Wikipedia', url: 'https://en.wikipedia.org/' },
  { title: 'webOS Archive', url: 'https://webosarchive.org/' },
  { title: 'GitHub', url: 'https://github.com/' },
  { title: 'Pyxis Project', url: 'https://github.com/geckos' },
];
/* eslint-enable pyxis/words */

export const isWeb = (url: string) => /^https?:\/\//i.test(url);
export function domain(url: string): string {
  try { return new URL(url).host.replace(/^www\./, ''); } catch { return url; }
}
/** An address as people read it. */
export function plain(url: string): string {
  const text = url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  try { return decodeURI(text); } catch { return text; }
}
export const nameOf = (page: Page) => page.title || domain(page.url);

export const initial = (page: Page) => Array.from(nameOf(page))[0]!.toUpperCase();

/** The address typed text means, or null when it is a search. */
export function addressFrom(text: string): string | null {
  const v = text.trim();
  if (!v || /\s/.test(v)) return null;
  let url: string | null = null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) {
    if (!isWeb(v)) return null;
    url = v;
  } else if (/^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:]+\])(:\d{1,5})?([/?#]|$)/i.test(v)) {
    url = `http://${v}`; // this computer, or one on the network
  } else if (/^[^\s/?#@]+\.[a-z\u00a1-\uffff]{2,}(:\d{1,5})?([/?#]|$)/i.test(v)) {
    url = `https://${v}`;
  }
  try { return url && new URL(url).href; } catch { return null; }
}

export type Day = 'today' | 'yesterday' | 'earlier';
export function dayOf(at: number, now: number): Day {
  const then = new Date(at);
  const today = new Date(now);
  if (then.toDateString() === today.toDateString()) return 'today';
  const before = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  return then.toDateString() === before.toDateString() ? 'yesterday' : 'earlier';
}
export function when(at: number, now: number): string {
  const day = dayOf(at, now);
  const then = new Date(at);
  if (day === 'today') {
    const minutes = Math.floor((now - at) / 60_000);
    if (minutes < 1) return t('just now');
    return minutes < 60 ? t('{minutes}m ago', { minutes }) : t('{hours}h ago', { hours: Math.floor(minutes / 60) });
  }
  if (day === 'yesterday') return then.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const year = then.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric';
  return then.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year });
}

export function openTabFor(tabs: Tab[], url: string): Tab | undefined {
  const bare = url.split('#')[0];
  return tabs.find((tab) => tab.url.split('#')[0] === bare);
}
export function tabState(tab: Tab): string {
  if (tab.failed) return t('Not loaded');
  if (tab.loading) return t('Loading');
  return tab.playing ? t('Playing') : '';
}

export interface Suggestion { title: string; sub: string; kind: string; url: string; tab?: Tab; first?: boolean }
export function suggestionsFor(text: string, data: VelaState, now: number): Suggestion[] {
  const typed = text.trim();
  if (!typed) return [];
  const low = typed.toLowerCase();
  const address = addressFrom(typed);
  const its = address ? openTabFor(data.tabs, address) : undefined;
  const has = (page: Page) => page.title.toLowerCase().includes(low) || page.url.toLowerCase().includes(low);
  const found: Suggestion[] = data.tabs.filter((tab) => has(tab) || tab === its).slice(0, 3).map((tab) => ({
    title: nameOf(tab), sub: plain(tab.url), kind: t('Switch to tab'), url: tab.url, tab,
    // Enter goes to the open tab only when what was typed is its address, so
    // a word that happens to be in a title is still a search.
    first: tab === its || (low.length > 2 && domain(tab.url).startsWith(low)),
  }));
  if (address) found.push({ title: t('Go to {address}', { address: plain(address) }), sub: t('Address'), kind: '', url: address, first: true });
  found.push({
    title: t('Search for “{words}”', { words: typed }), sub: 'DuckDuckGo', kind: t('Search'), first: true,
    url: `https://duckduckgo.com/?q=${encodeURIComponent(typed)}`,
  });
  const fresh = (page: Page) => has(page) && !found.some((f) => f.url === page.url);
  found.push(...data.bookmarks.filter(fresh).slice(0, 3).map((b) => ({ title: nameOf(b), sub: plain(b.url), kind: t('Bookmark'), url: b.url })));
  found.push(...data.history.filter(fresh).slice(0, 3).map((h) => ({ title: nameOf(h), sub: plain(h.url), kind: t('Visited {when}', { when: when(h.visitedAt, now) }), url: h.url })));
  return found.slice(0, 7);
}

export const bookmarkCount = (count: number) => tn(count, { one: '{count} bookmark', other: '{count} bookmarks' });
export const pageCount = (count: number) => tn(count, { one: '{count} page', other: '{count} pages' });

/** How the desktop looks (geckos: gecko/patches/pyxis/browser/modules/PyxisLook.sys.mjs). */
export interface Look {
  theme: 'light' | 'dark';
  wallpaper: string;
  motion: WallpaperMotion;
  pinnedTime: number | null;
  animations: AnimationMode;
  utcOffsetMinutes: number;
  location: GeoPoint | null;
}
/** Before Vela has said, and where it says nothing: a new desktop's look. */
export const plainLook = (): Look => ({
  theme: 'light', wallpaper: 'daylight', motion: 'flow', pinnedTime: null, animations: 'full',
  utcOffsetMinutes: -new Date().getTimezoneOffset(), location: null,
});
/** The wallpaper's colours at `now`, as the desktop works them out. */
export const paletteOf = (look: Look, now: number) => skyFor(look.wallpaper, {
  nowMs: now, utcOffsetMinutes: look.utcOffsetMinutes, location: look.location, time: look.pinnedTime, daySpeed: 1, anchorMs: now,
}).palette;

export function greetingAt(hour: number): string {
  if (hour < 5) return t('Good night');
  if (hour < 12) return t('Good morning');
  return hour < 18 ? t('Good afternoon') : t('Good evening');
}
