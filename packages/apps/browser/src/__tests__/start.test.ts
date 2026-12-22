/// <reference types="node" />
// Vela's start page against a stand-in for the bridge Vela gives it.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { StartPage } from '../start/StartPage';
import { plainLook, type Look } from '../start/model';
import { resolveTheme } from '@pyxis/app-sdk';
import type { VelaBridge, VelaState as State } from '../start/model';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PATCHES = resolve(__dirname, '../../../../../../geckos/gecko/patches/pyxis/browser');

type Page = State['bookmarks'][number];
const NOW = new Date(2026, 11, 22, 14, 30).getTime();
const HOUR = 3_600_000;
const state = (): State => ({
  tabs: [
    { id: 1, url: 'https://news.example/today', title: 'Night trains' },
    { id: 2, url: 'http://localhost:3000/', title: 'localhost', failed: true },
  ],
  bookmarks: [
    { url: 'https://news.example/today', title: 'News' },
    { url: 'https://github.com/', title: 'GitHub' },
  ],
  history: [
    { url: 'https://a.example/', title: 'A', visitedAt: NOW - HOUR },
    { url: 'https://b.example/', title: '', visitedAt: NOW - 20 * HOUR },
    { url: 'https://c.example/', title: 'C', visitedAt: NOW - 200 * HOUR },
  ],
  historyCount: 3,
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const all = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const flush = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });
const click = async (s: string, init = {}) => { const went = fireEvent.click($(s), init); await flush(); return went; };
function type(text: string) {
  fireEvent.change($('.st-search input'), { target: { value: text } });
  return all('[role=listbox] .mochi-item-title').map((o) => o.textContent);
}
const chosen = () => $('[role=listbox] [aria-selected=true] .mochi-item-title').textContent;

let changed: () => void;
function bridgeFor(current: State): VelaBridge {
  return {
    getLook: vi.fn(async () => plainLook()),
    getState: vi.fn(async () => structuredClone(current)),
    onChange: vi.fn((cb: () => void) => { changed = cb; }),
    switchToTab: vi.fn(async () => true),
    addBookmark: vi.fn(async ({ url, title }: Page) => {
      if (current.bookmarks.some((b) => b.url === url)) return { added: false, reason: 'exists' as const };
      current.bookmarks.unshift({ url, title });
      return { added: true };
    }),
    removeBookmark: vi.fn(async (url: string) => { current.bookmarks = current.bookmarks.filter((b) => b.url !== url); return true; }),
    removeFromHistory: vi.fn(async () => true),
    clearHistory: vi.fn(async () => { current.history = []; current.historyCount = 0; return true; }),
  };
}
async function open(bridge?: VelaBridge) {
  window.pyxisStart = bridge;
  render(createElement(StartPage));
  await flush();
}

beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); delete window.pyxisStart; });

describe("Vela's start page", () => {
  it('without the bridge is the search and five sites, and no empty places', async () => {
    await open();
    expect($('.st-places')).toBeNull();
    expect(all('.st-tiles a')).toHaveLength(5);
    expect(type('github')).toEqual([]);
  });

  it('is the same in a private window, where the bridge refuses', async () => {
    await open({ ...bridgeFor(state()), getState: async () => { throw new Error('no'); } });
    expect(all('.st-tiles a')).toHaveLength(5);
    expect($('[data-add]')).toBeNull();
  });

  it('lists places, open tabs and what each is doing', async () => {
    await open(bridgeFor(state()));
    expect(all('[data-place] .mochi-item-subtitle').map((n) => n.textContent)).toEqual(['2 sites', '2 bookmarks', '3 pages, last 1h ago']);
    expect($('[data-tabs-open]').textContent).toBe('2 tabs open');
    expect(all('[data-tab]').map((n) => n.getAttribute('aria-label'))).toEqual([
      'Show Night trains (news.example)', 'Show localhost (localhost:3000), Not loaded']);
  });

  it('shows the tab an address is already open in, and leaves a Ctrl click alone', async () => {
    const bridge = bridgeFor(state());
    await open(bridge);
    await click('.st-tiles a', { ctrlKey: true });
    expect(bridge.switchToTab).not.toHaveBeenCalled();
    expect(await click('.st-tiles a')).toBe(false);
    expect(bridge.switchToTab).toHaveBeenCalledWith(1);
  });

  it('keeps a word in a tab’s title a search, and its address the tab', async () => {
    await open(bridgeFor(state()));
    expect(type('night')).toEqual(['Night trains', 'Search for “night”']);
    expect(chosen()).toBe('Search for “night”');
    type('news.example');
    expect(chosen()).toBe('Night trains');
    type('localhost:3000');
    expect(chosen()).toBe('localhost');
    fireEvent.keyDown($('.st-search input'), { key: 'ArrowDown' });
    expect(chosen()).toBe('Go to localhost:3000');
    fireEvent.keyDown($('.st-search input'), { key: 'Escape' });
    expect($('[role=listbox]').hidden).toBe(true);
  });

  it.each([
    ['example.com', 'Go to example.com'], ['192.168.1.1:8080/x', 'Go to 192.168.1.1:8080/x'],
    ['javascript:alert(1)', 'Search for “javascript:alert(1)”'], ['file:///etc/passwd', 'Search for “file:///etc/passwd”'],
    ['two words.com', 'Search for “two words.com”'], ['someone@example.com', 'Search for “someone@example.com”'],
  ])('takes %s to mean: %s', async (typed, first) => {
    await open(bridgeFor(state()));
    expect(type(typed)[0]).toBe(first);
    expect(chosen()).toBe(first);
  });

  it('groups history by day, and says when it is only part of it', async () => {
    const s = state();
    s.historyCount = 1204;
    await open(bridgeFor(s));
    await click('[data-place=history]');
    expect(all('.st-front h2').map((n) => n.textContent)).toEqual(['Today', 'Yesterday', 'Earlier']);
    expect($('.st-front .st-note').textContent).toBe('The newest 3 of 1,204 pages. Ctrl H shows them all.');
  });

  it('shows an icon only when Vela carries the picture itself', async () => {
    const s = state();
    s.tabs[0]!.icon = 'https://tracker.example/i.png';
    s.tabs[1]!.icon = 'data:image/png;base64,AA';
    await open(bridgeFor(s));
    expect(all('[data-tab] img').map((n) => n.getAttribute('src'))).toEqual(['data:image/png;base64,AA']);
  });

  it('adds a bookmark, and says why it can’t', async () => {
    const bridge = bridgeFor(state());
    await open(bridge);
    await click('[data-add]');
    const save = async (url: string) => {
      fireEvent.change($('[data-new-address]'), { target: { value: url } });
      fireEvent.submit($('.st-form'));
      await flush();
    };
    await save('nope');
    expect($('.st-form .st-error').textContent).toMatch(/^Enter an address/);
    await save('github.com');
    expect($('.st-form .st-error').textContent).toMatch(/already/);
    act(() => changed()); // a tab changing must not wipe the form
    await flush();
    expect($<HTMLInputElement>('[data-new-address]').value).toBe('github.com');
    await save('pyxis.example');
    expect(bridge.addBookmark).toHaveBeenLastCalledWith({ url: 'https://pyxis.example/', title: 'pyxis.example' });
    expect($('.st-front [role=heading]').textContent).toBe('Top Sites');
  });

  it('removes in Edit, and moves the focus to the next row', async () => {
    const bridge = bridgeFor(state());
    await open(bridge);
    await click('[data-place=bookmarks]');
    await click('[data-edit]');
    await click('[data-remove]');
    expect(bridge.removeBookmark).toHaveBeenCalledWith('https://news.example/today');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Remove GitHub');
  });

  it('clears history only after asking', async () => {
    const bridge = bridgeFor(state());
    await open(bridge);
    await click('[data-place=history]');
    await click('[data-clear]');
    expect($('[role=dialog]').textContent).toMatch(/This removes everything in Vela’s history \(3 pages\)/);
    expect(document.activeElement?.textContent).toContain('Cancel');
    expect(bridge.clearHistory).not.toHaveBeenCalled();
    fireEvent.click(all('.mochi-dialog-actions button')[1]!);
    await flush();
    expect($('.st-empty').textContent).toMatch(/^Pages you visit/);
  });
});

describe.runIf(existsSync(PATCHES))('the start page and Vela agree', () => {
  it('on every call the page makes', () => {
    const child = readFileSync(resolve(PATCHES, 'actors/PyxisStartChild.sys.mjs'), 'utf8');
    const parent = readFileSync(resolve(PATCHES, 'actors/PyxisStartParent.sys.mjs'), 'utf8');
    for (const name of Object.keys(bridgeFor(state())).filter((n) => n !== 'onChange')) {
      expect(child).toContain(`"${name}"`);
      expect(parent).toContain(`"PyxisStart:${name}"`);
    }
  });
  it('on the sites a new profile starts with', async () => {
    const seeded = readFileSync(resolve(PATCHES, 'base/content/default-bookmarks.html.PYXIS_DIFF'), 'utf8');
    await open();
    const sites = all('.st-tiles a').map((n) => `${n.getAttribute('href')} ${n.querySelector('.mochi-item-title')!.textContent}`);
    expect([...seeded.matchAll(/^\+.*href="([^"]+)" add_date="\d+">([^<]+)</gmi)].map((m) => `${m[1]} ${m[2]}`)).toEqual(sites);
  });
});

describe('the look', () => {
  const root = () => document.documentElement.dataset.mochiTheme;
  const sky = () => $('.st').style.getPropertyValue('--sky');
  it('takes the theme from the setting, not the hour, and the sky from the wallpaper', async () => {
    let look: Look = { ...plainLook(), theme: 'dark' };
    let changed = () => {};
    await open({ ...bridgeFor(state()), getLook: async () => look, onChange: (cb) => { changed = cb; } });
    expect(root()).toBe('dark');
    const day = sky();
    look = { ...look, theme: 'light', pinnedTime: 120 };
    changed();
    await flush();
    expect(root()).toBe('light');
    expect(sky()).not.toBe(day);
    const night = sky();
    look = { ...look, wallpaper: 'forest' };
    changed();
    await flush();
    expect(sky()).not.toBe(night);
  });
  it('has the look on its first frame, before Vela answers', () => {
    window.pyxisStart = { ...bridgeFor(state()), look: { ...plainLook(), theme: 'dark' }, getLook: () => new Promise(() => {}) };
    render(createElement(StartPage));
    expect(root()).toBe('dark');
  });
});

describe.skipIf(!existsSync(PATCHES))("Vela's window around the page", () => {
  const read = (path: string) => readFileSync(resolve(PATCHES, path), 'utf8');
  it('is dark exactly when the shell is', async () => {
    // The browser's own copy of the rule, which can't import the SDK.
    const { isDark } = await import(/* @vite-ignore */ `data:text/javascript,${encodeURIComponent(read('modules/PyxisSun.sys.mjs'))}`);
    const places = [null, { lat: 40.7, lon: -74 }, { lat: 51.5, lon: 0 }, { lat: -36.8, lon: 174.8 }, { lat: 69.6, lon: 19 }];
    for (const theme of ['light', 'dark', 'auto'] as const)
      for (const location of places)
        for (let i = 0; i < 700; i++) {
          const at = NOW + i * 12.37 * HOUR;
          expect(isDark({ theme, location, utcOffsetMinutes: -300 }, at), `${theme} ${JSON.stringify(location)} ${at}`)
            .toBe(resolveTheme(theme, at, -300, location) === 'dark');
        }
  });
  it("wears Remochi's colours", () => {
    const css = read('themes/shared/pyxis-window.css');
    const remochi = readFileSync(resolve(__dirname, '../../../../../node_modules/remochi/dist/index.esm.css'), 'utf8').toLowerCase();
    for (const [, light, dark] of css.matchAll(/--px-(?:pane|ink|primary): light-dark\((#\w+), (#\w+)\)/g))
      for (const c of [light, dark]) expect(remochi.includes(c) || remochi.includes(c.replace(/^#(.)\1(.)\2(.)\3$/, '#$1$2$3')), c).toBe(true);
  });
});
