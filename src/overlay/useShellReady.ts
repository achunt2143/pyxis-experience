import { useEffect } from 'react';
import { getSetting, SETTING_KEYS, shellReady, type ShellSurface } from '@pyxis/app-sdk';

/**
 * What each half of the shell reads before it looks like itself. Until these
 * answer it draws the defaults, and opening on those would show the user the
 * wrong wallpaper for a moment.
 */
const READS: Record<ShellSurface, readonly string[]> = {
  desktop: [
    SETTING_KEYS.wallpaper,
    SETTING_KEYS.wallpaperMotion,
    SETTING_KEYS.wallpaperPinnedTime,
    SETTING_KEYS.location,
    SETTING_KEYS.animations,
  ],
  overlay: [
    SETTING_KEYS.theme,
    SETTING_KEYS.launchBarPosition,
    SETTING_KEYS.clock24h,
    SETTING_KEYS.animations,
  ],
};

/** On the page once that half has drawn: the wallpaper's renderer; the strip and the launch bar. */
const DRAWN: Record<ShellSurface, readonly string[]> = {
  desktop: ['[data-wallpaper-backend]:not([data-wallpaper-backend=""])'],
  overlay: ['[data-shell-edge="top"]', '[data-shell-edge="bottom"], [data-shell-edge="left"]'],
};

/** A slow or broken read must not hold the screen: Evo would wait longer still. */
const READ_LIMIT_MS = 2000;
const DRAWN_LIMIT_MS = 4000;

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** The next frame, or 250 ms where frames are not coming. */
const frame = () =>
  Promise.race([new Promise<void>((done) => requestAnimationFrame(() => done())), sleep(250)]);

export async function whenPainted(surface: ShellSurface, root: ParentNode = document): Promise<void> {
  await Promise.race([Promise.allSettled(READS[surface].map((key) => getSetting(key))), sleep(READ_LIMIT_MS)]);
  await Promise.race([document.fonts?.ready ?? Promise.resolve(), sleep(READ_LIMIT_MS)]);
  const until = Date.now() + DRAWN_LIMIT_MS;
  while (DRAWN[surface].some((selector) => !root.querySelector(selector)) && Date.now() < until) await sleep(30);
  // One frame for React to put the answers on the page, one to draw them,
  // one for the picture to have gone out.
  for (let i = 0; i < 3; i++) await frame();
}

/** Tell Evo, once, that this half of the shell has painted. */
export function useShellReady(surface: ShellSurface, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    let gone = false;
    void whenPainted(surface).then(() => {
      if (!gone) void shellReady(surface);
    });
    return () => {
      gone = true;
    };
  }, [surface, enabled]);
}
