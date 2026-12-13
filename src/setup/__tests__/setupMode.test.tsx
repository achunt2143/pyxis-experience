import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import { echoClient } from '@pyxis/app-sdk';
import { resetMockSetup } from '../../../packages/app-sdk/src/setupMock';
import { __resetAppsStore, useApps } from '../../hooks/useApps';
import { SETUP_APP_ID, __resetSetupMode, loadSetupMode, setupDecision } from '../setupMode';
import { setupLaunchVerdict, useSetupLaunch } from '../useSetupLaunch';

/** Bloom's whole part in setup (§5.4): launch at start in live and first-boot, pin in live. */

describe('setupDecision', () => {
  it('live: launch, list, pin, named Install Pyxis', () => {
    expect(setupDecision('live')).toEqual({ launchAtStart: true, listed: true, pinned: true, name: 'Install Pyxis' });
  });
  it('first boot: launch and list, but not pinned', () => {
    expect(setupDecision('first-boot')).toEqual({ launchAtStart: true, listed: true, pinned: false, name: 'Welcome to Pyxis' });
  });
  it('installed, or not known: nothing of setup shows', () => {
    for (const mode of ['installed', null] as const) {
      expect(setupDecision(mode)).toEqual({ launchAtStart: false, listed: false, pinned: false, name: null });
    }
  });
});

describe('setupLaunchVerdict', () => {
  const base = { mode: 'live' as const, modeLoaded: true, appsLoaded: true, appPresent: true, settled: false };
  it('launches once both answers are in and the app exists', () => {
    expect(setupLaunchVerdict(base)).toBe('launch');
    expect(setupLaunchVerdict({ ...base, mode: 'first-boot' })).toBe('launch');
  });
  it('waits for the mode, the registry and the app', () => {
    expect(setupLaunchVerdict({ ...base, modeLoaded: false })).toBe('wait');
    expect(setupLaunchVerdict({ ...base, appsLoaded: false })).toBe('wait');
    expect(setupLaunchVerdict({ ...base, appPresent: false })).toBe('wait');
  });
  it('never launches on an installed system, an unanswered service, or twice', () => {
    expect(setupLaunchVerdict({ ...base, mode: 'installed' })).toBe('never');
    expect(setupLaunchVerdict({ ...base, mode: null })).toBe('never');
    expect(setupLaunchVerdict({ ...base, settled: true })).toBe('never');
  });
});

function Probe({ launch }: { launch: (id: string, name: string) => void }) {
  useSetupLaunch(launch);
  const { apps, pinned, byId } = useApps();
  return (
    <div
      data-listed={apps.some((a) => a.id === SETUP_APP_ID)}
      data-pinned={pinned.some((a) => a.id === SETUP_APP_ID)}
      data-name={byId(SETUP_APP_ID)?.name ?? ''}
    />
  );
}

describe('the shell, with the dev mock', () => {
  beforeEach(() => {
    localStorage.clear();
    __resetAppsStore();
    __resetSetupMode();
  });
  afterEach(() => {
    resetMockSetup(null);
  });

  it('live: launches Install Pyxis once, and pins it in the launch bar', async () => {
    resetMockSetup('live');
    const launch = vi.fn();
    const { container, rerender } = render(<Probe launch={launch} />);
    await waitFor(() => expect(launch).toHaveBeenCalledTimes(1));
    expect(launch).toHaveBeenCalledWith(SETUP_APP_ID, 'Install Pyxis');
    const el = container.firstElementChild as HTMLElement;
    expect(el.dataset.pinned).toBe('true');
    expect(el.dataset.listed).toBe('true');
    // A later render (or the registry changing) doesn't launch it again after "Try Pyxis".
    rerender(<Probe launch={launch} />);
    await act(async () => {
      await echoClient.callMethod('nova', 'org.pyxis.nova', 'List', {});
    });
    expect(launch).toHaveBeenCalledTimes(1);
  });

  it('first boot: launches Welcome to Pyxis, listed but not pinned', async () => {
    resetMockSetup('first-boot');
    const launch = vi.fn();
    const { container } = render(<Probe launch={launch} />);
    await waitFor(() => expect(launch).toHaveBeenCalledWith(SETUP_APP_ID, 'Welcome to Pyxis'));
    const el = container.firstElementChild as HTMLElement;
    expect(el.dataset.pinned).toBe('false');
    expect(el.dataset.listed).toBe('true');
  });

  it('installed: nothing is launched and the app is not in any list', async () => {
    resetMockSetup('installed');
    const launch = vi.fn();
    const { container } = render(<Probe launch={launch} />);
    await loadSetupMode();
    await waitFor(() => expect(container.firstElementChild).not.toBeNull());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(launch).not.toHaveBeenCalled();
    const el = container.firstElementChild as HTMLElement;
    expect(el.dataset.listed).toBe('false');
    expect(el.dataset.pinned).toBe('false');
  });

  it('a setup service that does not answer leaves the desktop alone', async () => {
    resetMockSetup('live');
    const spy = vi.spyOn(echoClient, 'callMethodStrict').mockImplementation(async (service, iface, method, args) => {
      if (iface === 'org.pyxis.setup') throw new Error('no such service');
      return echoClient.callMethod(service, iface, method, args);
    });
    const launch = vi.fn();
    render(<Probe launch={launch} />);
    await loadSetupMode();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(launch).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
