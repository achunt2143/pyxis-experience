// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { echoClient, type UpdateState } from '@pyxis/app-sdk';
import {
  $, $$, callsTo, checked, click, emit, installEcho, mountSettings, openSection, settle, stubCanvas, text, visibleText,
  type Mounted,
} from './testUtils';
import { historyRows, pageState, rolledBackText, whenText } from '../updatesModel';

vi.mock('../../../../app-sdk/src/usePyxisTheme', async (original) => ({
  ...(await original<object>()),
  usePyxisTheme: () => 'light',
}));
vi.mock('../../../../app-sdk/src/wallpaper/DynamicWallpaper', () => ({
  DynamicWallpaper: () => <div />,
}));

stubCanvas();

const IFACE = 'org.pyxis.update';
const NOW = Date.UTC(2026, 11, 5, 12, 0, 0);

const baseState = (over: Partial<UpdateState> = {}): UpdateState => ({
  current: { version: '0.7.0-alpha7', channel: 'dev', slot: 'A' },
  available: null,
  state: 'idle',
  progress: 0,
  error: null,
  lastCheck: NOW - 2 * 60 * 60 * 1000,
  rolledBack: null,
  etcShadowed: [],
  ...over,
});

const AVAILABLE = { version: '0.7.1-alpha7', sizeBytes: 412 * 1024 * 1024, notes: 'Updates in Settings.' };

/** What the scripted update service holds and was asked. */
const svc = {
  state: baseState(),
  history: [{ version: '0.7.0-alpha7', at: NOW - 9 * 86400_000, result: 'installed' }] as unknown[],
  /** Answers `check`/`download`/`setChannel`, or rejects them. */
  check: () => Promise.resolve({ available: AVAILABLE } as unknown),
  download: () => Promise.resolve({ ok: true } as unknown),
  setChannel: () => Promise.resolve({ ok: true } as unknown),
  getStateFails: false,
  calls: [] as string[],
};

let m: Mounted | undefined;

beforeEach(() => {
  installEcho();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  svc.state = baseState();
  svc.history = [{ version: '0.7.0-alpha7', at: NOW - 9 * 86400_000, result: 'installed' }];
  svc.check = () => Promise.resolve({ available: AVAILABLE });
  svc.download = () => Promise.resolve({ ok: true });
  svc.setChannel = () => Promise.resolve({ ok: true });
  svc.getStateFails = false;
  svc.calls = [];
  const generic = vi.mocked(echoClient.callMethodStrict).getMockImplementation()!;
  vi.mocked(echoClient.callMethodStrict).mockImplementation((service, iface, method, args) => {
    if (iface !== IFACE) return generic(service, iface, method, args);
    svc.calls.push(method);
    switch (method) {
      case 'getState':
        return svc.getStateFails ? Promise.reject(new Error('no service')) : Promise.resolve(structuredClone(svc.state));
      case 'getHistory':
        return Promise.resolve({ entries: svc.history });
      case 'check':
        return svc.check();
      case 'download':
        return svc.download();
      case 'setChannel':
        return svc.setChannel().then((r) => {
          if ((r as { ok?: boolean }).ok) svc.state = { ...svc.state, current: { ...svc.state.current, channel: String(args?.channel) } };
          return r;
        });
      default:
        return Promise.resolve(undefined);
    }
  });
});
afterEach(() => {
  m?.unmount();
  m = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const open = async () => {
  m = await mountSettings();
  await openSection(m.host, 'updates');
  return m;
};
const stateOf = () => $(m!.host, '[data-update-state]')!.dataset.updateState;
const action = (name: string) => $(m!.host, `[data-update-action="${name}"] button`);
const flush = () => act(async () => { await settle(); });

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Settings → Updates: the page', () => {
  it('is a section on the rail with the suites\' selectors, and shows the version, channel and history', async () => {
    await open();
    expect($(m!.host, '[data-settings-stage]')!.dataset.settingsStage).toBe('updates');
    expect(text(m!.host, '[data-settings-stage] h1')).toBe('Updates');
    expect(stateOf()).toBe('idle');
    expect(text(m!.host, '[data-update="version"]')).toContain('0.7.0-alpha7');
    expect(text(m!.host, '[data-update="channel"]')).toContain('Dev');
    expect(text(m!.host, '[data-update-headline]')).toBe('Up to date');
    expect($$(m!.host, '[data-update-history]').map((r) => r.dataset.updateHistory)).toEqual(['installed']);
    expect(checked($(m!.host, '[data-update-channel="dev"]'))).toBe(true);
    expect(checked($(m!.host, '[data-update-channel="stable"]'))).toBe(false);
    // Nothing to download or restart into yet; checking is possible.
    expect(action('check')).not.toBeNull();
    expect(action('check')!.hasAttribute('disabled')).toBe(false);
    expect(action('download')).toBeNull();
    expect(action('restart')).toBeNull();
    expect($(m!.host, '[data-update-rolled-back]')).toBeNull();
  });

  it('Check now: shows checking while the call is pending, then the update it found', async () => {
    const pending = deferred<unknown>();
    svc.check = () => pending.promise;
    await open();
    await click(action('check')!);
    expect(stateOf()).toBe('checking');
    expect(action('check')!.hasAttribute('disabled')).toBe(true);
    svc.state = baseState({ available: AVAILABLE, lastCheck: NOW });
    pending.resolve({ available: AVAILABLE });
    await flush();
    expect(stateOf()).toBe('available');
    expect(text(m!.host, '[data-update-headline]')).toBe('Pyxis 0.7.1-alpha7 is available.');
    expect(action('download')!.textContent).toContain('412 MB');
    expect(visibleText(m!.host)).toContain('Updates in Settings.');
  });

  it('a check that finds nothing says it is up to date; one that fails says why', async () => {
    svc.check = () => Promise.resolve({ available: null });
    await open();
    await click(action('check')!);
    expect(stateOf()).toBe('idle');
    expect($(m!.host, '[data-update-error]')).toBeNull();

    svc.check = () => Promise.reject(new Error('Method failed: metered connection'));
    svc.state = baseState({ state: 'error', error: 'metered connection' });
    await click(action('check')!);
    expect(stateOf()).toBe('error');
    expect(text(m!.host, '[data-update-error]')).toBe('metered connection');
    expect(action('check')!.hasAttribute('disabled')).toBe(false);
  });

  it('Download: shows the phase and percent from the signals, then offers Restart', async () => {
    svc.state = baseState({ available: AVAILABLE });
    const pending = deferred<unknown>();
    svc.download = () => pending.promise;
    await open();
    expect(stateOf()).toBe('available');
    await click(action('download')!);
    expect(stateOf()).toBe('downloading');
    expect(action('download')).toBeNull();
    emit(IFACE, 'UpdateProgress', { phase: 'download', progress: 0.4 });
    expect(text(m!.host, '[data-update-progress]')).toBe('Downloading… 40%');
    emit(IFACE, 'UpdateProgress', { phase: 'verify', progress: 1 });
    expect(text(m!.host, '[data-update-progress]')).toBe('Verifying… 100%');

    svc.state = baseState({ available: AVAILABLE, state: 'ready', progress: 1 });
    pending.resolve({ ok: true });
    emit(IFACE, 'UpdateReady', { version: AVAILABLE.version });
    await flush();
    expect(stateOf()).toBe('ready');
    expect(text(m!.host, '[data-update-headline]')).toContain('ready');
    expect(action('restart')).not.toBeNull();
    expect(action('download')).toBeNull();
  });

  it('Restart asks first, in its own words, then uses the power call', async () => {
    svc.state = baseState({ available: AVAILABLE, state: 'ready', progress: 1 });
    await open();
    expect(stateOf()).toBe('ready');
    await click(action('restart')!);
    expect(document.body.textContent).toContain('Restart to update?');
    expect(callsTo('power', 'reboot')).toHaveLength(0);
    const confirm = $$(document.body, '[role="dialog"] button').find((b) => b.textContent!.includes('Restart'))!;
    await click(confirm);
    expect(callsTo('power', 'reboot')).toHaveLength(1);
  });

  it('a dismissed root-access dialog shows as Cancelled and leaves the update downloadable', async () => {
    svc.state = baseState({ available: AVAILABLE });
    svc.download = () => Promise.reject(new Error('Method failed: {"reason":"denied","error":"Cancelled"}'));
    await open();
    await click(action('download')!);
    expect(stateOf()).toBe('available');
    expect(text(m!.host, '[data-update-error]')).toBe('Cancelled.');
    expect(action('download')).not.toBeNull();
    expect(action('restart')).toBeNull();
  });

  it('a download that outlasts the wait for its answer is no error, and is followed to the end', async () => {
    svc.state = baseState({ available: AVAILABLE });
    const pending = deferred<unknown>();
    svc.download = () => pending.promise;
    await open();
    await click(action('download')!);
    svc.state = baseState({ available: AVAILABLE, state: 'downloading', progress: 0.8 });
    pending.reject(new Error('Echo request timed out after 150000ms (org.pyxis.update.download)'));
    await flush();
    expect(stateOf()).toBe('downloading');
    expect($(m!.host, '[data-update-error]')?.textContent ?? '').toBe('');
    emit(IFACE, 'UpdateProgress', { phase: 'download', progress: 0.9 });
    expect(text(m!.host, '[data-update-progress]')).toBe('Downloading… 90%');
    svc.state = baseState({ available: AVAILABLE, state: 'ready', progress: 1 });
    emit(IFACE, 'UpdateReady', { version: AVAILABLE.version });
    await flush();
    expect(stateOf()).toBe('ready');
    expect(action('restart')).not.toBeNull();
  });

  it('a download the service reports as not ok is an error, never "ready"', async () => {
    svc.state = baseState({ available: AVAILABLE });
    svc.download = () => Promise.resolve({ ok: false, error: 'the spare slot is too small' });
    await open();
    await click(action('download')!);
    expect(stateOf()).toBe('available');
    expect(text(m!.host, '[data-update-error]')).toBe('the spare slot is too small');
  });

  it('shows "Pyxis went back to <ver> because <reason>" when rolledBack is set', async () => {
    svc.state = baseState({
      rolledBack: { from: '0.7.1-alpha7', to: '0.7.0-alpha7', reason: 'the shell did not draw its first window', at: NOW - 3600_000 },
    });
    await open();
    const banner = $(m!.host, '[data-update-rolled-back]')!;
    expect(banner.getAttribute('role')).toBe('alert');
    expect(text(m!.host, '[data-update-rolled-back-text]')).toBe(
      'Pyxis went back to 0.7.0-alpha7 because the shell did not draw its first window.'
    );
    expect(banner.textContent).toContain('0.7.1-alpha7');
  });

  it('picks a channel through setChannel, and keeps the old one when it is refused', async () => {
    await open();
    await click($(m!.host, '[data-update-channel="beta"]')!);
    expect(svc.calls.filter((c) => c === 'setChannel')).toHaveLength(1);
    expect(checked($(m!.host, '[data-update-channel="beta"]'))).toBe(true);
    expect(checked($(m!.host, '[data-update-channel="dev"]'))).toBe(false);

    svc.setChannel = () => Promise.reject(new Error('Method failed: {"reason":"timeout","error":"x"}'));
    await click($(m!.host, '[data-update-channel="stable"]')!);
    expect(checked($(m!.host, '[data-update-channel="beta"]'))).toBe(true);
    expect(checked($(m!.host, '[data-update-channel="stable"]'))).toBe(false);
    expect(text(m!.host, '[data-update-channel-error]')).toBe('No answer in time, so nothing was changed.');

    // The same channel again asks for nothing.
    const before = svc.calls.length;
    await click($(m!.host, '[data-update-channel="beta"]')!);
    expect(svc.calls.length).toBe(before);
  });

  it('with no update service says so, and offers nothing it cannot do', async () => {
    svc.getStateFails = true;
    await open();
    expect(stateOf()).toBe('unavailable');
    expect(text(m!.host, '[data-update-headline]')).toBe('The update service didn’t answer.');
    expect(action('check')!.hasAttribute('disabled')).toBe(true);
    expect(action('download')).toBeNull();
    expect(action('restart')).toBeNull();
  });

  it('joins an install already running elsewhere: downloading, with the service\'s progress', async () => {
    svc.state = baseState({ available: AVAILABLE, state: 'downloading', progress: 0.5 });
    await open();
    expect(stateOf()).toBe('downloading');
    expect(text(m!.host, '[data-update-progress]')).toBe('Installing… 50%');
    expect(action('check')!.hasAttribute('disabled')).toBe(true);
  });
});

describe('Updates: the model', () => {
  it('pageState folds the service state and a pending call into one state', () => {
    expect(pageState(undefined, '')).toBe('asking');
    expect(pageState(null, '')).toBe('unavailable');
    expect(pageState(baseState(), '')).toBe('idle');
    expect(pageState(baseState({ available: AVAILABLE }), '')).toBe('available');
    expect(pageState(baseState({ available: AVAILABLE }), 'downloading')).toBe('downloading');
    expect(pageState(baseState({ state: 'ready' }), '')).toBe('ready');
    expect(pageState(baseState({ state: 'error' }), 'checking')).toBe('checking');
  });

  it('words the rollback, with a fallback when no reason was given', () => {
    expect(rolledBackText({ from: 'b', to: 'a', reason: 'evo did not answer.', at: 0 })).toBe(
      'Pyxis went back to a because evo did not answer.'
    );
    expect(rolledBackText({ from: 'b', to: '', reason: '', at: 0 })).toBe(
      'Pyxis went back to the previous version because the new version didn’t start properly.'
    );
  });

  it('lists history newest first, and dates relative to now', () => {
    const rows = historyRows(
      [
        { version: '1', at: NOW - 5 * 86400_000, result: 'installed' },
        { version: '2', at: NOW - 60_000 * 5, result: 'rolled-back', detail: 'shell' },
      ],
      NOW
    );
    expect(rows.map((r) => r.label)).toEqual(['2', '1']);
    expect(rows[0]).toMatchObject({ text: 'Rolled back · 5 min ago', result: 'rolled-back', detail: 'shell' });
    expect(whenText(null, NOW)).toBe('Never');
    expect(whenText(NOW - 10_000, NOW)).toBe('Just now');
    expect(whenText(NOW - 3 * 3600_000, NOW)).toBe('3 h ago');
    expect(historyRows(null, NOW)).toEqual([]);
  });
});
