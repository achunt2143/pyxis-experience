import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, waitFor } from '@testing-library/react';
import { echoClient } from '@pyxis/app-sdk';
import { useShellReady } from '../useShellReady';

const Half = ({ surface, on = true }: { surface: 'desktop' | 'overlay'; on?: boolean }) => {
  useShellReady(surface, on);
  return null;
};

const reports = (spy: { mock: { calls: unknown[][] } }) =>
  spy.mock.calls.filter((c) => c[2] === 'ShellReady').map((c) => (c[3] as { surface: string }).surface);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('telling Evo the shell has painted', () => {
  it('waits for the bars, then reports once', async () => {
    const spy = vi.spyOn(echoClient, 'callMethod');
    render(<Half surface="overlay" />);
    await new Promise((r) => setTimeout(r, 300));
    expect(reports(spy)).toEqual([]);
    document.body.insertAdjacentHTML('beforeend', '<i data-shell-edge="top"></i><i data-shell-edge="left"></i>');
    await waitFor(() => expect(reports(spy)).toEqual(['overlay']), { timeout: 3000 });
  });

  it('waits for the wallpaper to have a renderer', async () => {
    const spy = vi.spyOn(echoClient, 'callMethod');
    document.body.insertAdjacentHTML('beforeend', '<i id="w" data-wallpaper-backend=""></i>');
    render(<Half surface="desktop" />);
    await new Promise((r) => setTimeout(r, 300));
    expect(reports(spy)).toEqual([]);
    document.getElementById('w')!.setAttribute('data-wallpaper-backend', 'webgl');
    await waitFor(() => expect(reports(spy)).toEqual(['desktop']), { timeout: 3000 });
  });

  it('says nothing from the desktop standing in for the overlay', async () => {
    const spy = vi.spyOn(echoClient, 'callMethod');
    document.body.insertAdjacentHTML('beforeend', '<i data-shell-edge="top"></i><i data-shell-edge="bottom"></i>');
    render(<Half surface="overlay" on={false} />);
    await new Promise((r) => setTimeout(r, 400));
    expect(reports(spy)).toEqual([]);
  });

  it("uses the names Evo and the bridge use", () => {
    const geckos = resolve(__dirname, '../../../../geckos');
    const evo = readFileSync(resolve(geckos, 'evo/src/shell/reveal.rs'), 'utf8');
    expect(evo).toContain('"desktop" => core.desktop = true');
    expect(evo).toContain('"overlay" => core.overlay = true');
    const bridge = readFileSync(
      resolve(geckos, 'gecko/patches/pyxis/toolkit/actors/PyxisBridgeParent.sys.mjs'),
      'utf8'
    );
    expect(bridge).toContain('ShellReady: "windows:manage"');
  });
});
