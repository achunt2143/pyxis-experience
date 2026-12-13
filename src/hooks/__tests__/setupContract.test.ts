import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  SETUP_IFACE,
  SETUP_METHODS,
  SETUP_SIGNALS,
  SETUP_STEPS,
  createFirstBootAccount,
  deriveUserName,
  echoClient,
  getSetupMode,
  listSetupDisks,
  listSetupKeyboards,
  listSetupLanguages,
  onSetupFinished,
  onSetupProgress,
  setupErrorText,
  startInstall,
  type SetupInstallRequest,
  type SetupProgressEvent,
} from '@pyxis/app-sdk';
import { MOCK_SETUP_INSTALL_MS, resetMockSetup } from '../../../packages/app-sdk/src/setupMock';

/**
 * Setup contract tests: the SDK's `setup.ts` and its dev mock against
 * `org.pyxis.setup` (§5.2 of the install/update plan). The method and signal
 * names are read out of `echo/src/services/setup.rs`. That file is written by
 * the setup-svc lane: until it exists the first test FAILS on purpose, naming
 * the path, so an integration run can't pass without the service.
 *
 * The geckos checkout is found by walking up from here (worktrees too);
 * GECKOS_DIR overrides it.
 */
function findGeckos(): string | null {
  const fromEnv = process.env.GECKOS_DIR;
  if (fromEnv && existsSync(resolve(fromEnv, 'echo'))) return fromEnv;
  for (let dir = __dirname; dirname(dir) !== dir; dir = dirname(dir)) {
    const candidate = resolve(dir, 'geckos');
    if (existsSync(resolve(candidate, 'echo/src/services')) || existsSync(resolve(candidate, 'docs/internal'))) {
      return candidate;
    }
  }
  return null;
}

const GECKOS = findGeckos();
const SETUP_RS = resolve(GECKOS ?? '<geckos checkout not found>', 'echo/src/services/setup.rs');

const request = (over: Partial<SetupInstallRequest> = {}): SetupInstallRequest => ({
  diskId: '3f9a1c07b2d4e611',
  confirm: 'Samsung SSD 970 EVO',
  account: { name: 'ada', fullName: 'Ada Lovelace', password: 'correct horse' },
  timezone: 'Europe/London',
  keyboard: 'gb',
  language: 'en_GB.UTF-8',
  encryption: null,
  ...over,
});

beforeEach(() => {
  localStorage.clear();
  resetMockSetup('live');
});
afterEach(() => {
  resetMockSetup(null);
  vi.useRealTimers();
});

describe('org.pyxis.setup in echo', () => {
  it('setup.rs exists and implements every method, signal and reply field the SDK uses', () => {
    expect(existsSync(SETUP_RS), `${SETUP_RS} does not exist yet (written by the setup-svc lane); rerun when it lands`).toBe(true);
    const rust = readFileSync(SETUP_RS, 'utf8');
    const daemonRs = resolve(GECKOS!, 'echo/src/bin/daemon.rs');
    const daemon = existsSync(daemonRs) ? readFileSync(daemonRs, 'utf8') : '';
    const quoted = (name: string) => rust.includes(`"${name}"`);
    for (const method of Object.values(SETUP_METHODS)) {
      expect(quoted(method) || daemon.includes(`"${method}"`), `setup.rs and daemon.rs have no "${method}"`).toBe(true);
    }
    for (const signal of Object.values(SETUP_SIGNALS)) {
      expect(quoted(signal), `setup.rs has no "${signal}" signal`).toBe(true);
    }
    for (const step of SETUP_STEPS) expect(quoted(step), `setup.rs has no "${step}" step`).toBe(true);
    for (const mode of ['live', 'first-boot', 'installed']) expect(quoted(mode), `setup.rs has no "${mode}" mode`).toBe(true);
    for (const field of [
      'mode', 'version', 'disks', 'id', 'model', 'vendor', 'sizeBytes', 'removable', 'bootMedium', 'transport', 'tooSmall',
      'layouts', 'languages', 'diskId', 'confirm', 'account', 'fullName', 'password', 'timezone', 'keyboard', 'language',
      'encryption', 'passphrase', 'started', 'reboot', 'step', 'progress', 'ok', 'error',
    ]) {
      expect(quoted(field), `setup.rs never reads or writes "${field}"`).toBe(true);
    }
  });

  it('the interface name is the plan\'s', () => {
    expect(SETUP_IFACE).toBe('org.pyxis.setup');
  });
});

describe('the dev mock matches the contract', () => {
  it('getMode answers per mode, and the mode follows the stored choice', async () => {
    for (const mode of ['live', 'first-boot', 'installed'] as const) {
      resetMockSetup(mode);
      expect(await getSetupMode()).toEqual({ mode, version: expect.any(String) });
    }
    resetMockSetup(null);
    expect((await getSetupMode())?.mode).toBe('installed');
    localStorage.setItem('pyxis.mock.setup', 'live');
    expect((await getSetupMode())?.mode).toBe('live');
  });

  it('lists two usable disks and a too-small one, exactly one the boot medium', async () => {
    const disks = await listSetupDisks();
    expect(disks).toHaveLength(3);
    expect(disks.filter((d) => d.bootMedium)).toHaveLength(1);
    expect(disks.filter((d) => d.tooSmall)).toHaveLength(1);
    for (const d of disks) expect(Object.keys(d).sort()).toEqual(
      ['bootMedium', 'id', 'model', 'removable', 'sizeBytes', 'tooSmall', 'transport', 'vendor'].sort()
    );
    expect((await listSetupKeyboards()).length).toBeGreaterThan(1);
    expect((await listSetupLanguages()).length).toBeGreaterThan(0);
  });

  it('refuses what the real service refuses, as rejections with words', async () => {
    await expect(startInstall(request({ confirm: 'samsung' }))).rejects.toThrow(/does not match/);
    await expect(startInstall(request({ diskId: '9c02ae5571d3b8f0', confirm: 'Ultra Fit' }))).rejects.toThrow(/running from/);
    await expect(startInstall(request({ diskId: '51d7e0c9a3b6f284', confirm: 'SD Card Reader' }))).rejects.toThrow(/smaller/);
    await expect(startInstall(request({ account: { name: 'Ada!', fullName: '', password: 'x' } }))).rejects.toThrow(/user name/);
    await expect(startInstall(request({ account: { name: 'ada', fullName: '', password: '' } }))).rejects.toThrow(/password/);
    resetMockSetup('first-boot');
    await expect(startInstall(request())).rejects.toThrow(/live medium/);
    resetMockSetup('live');
    await expect(createFirstBootAccount({ account: request().account, timezone: 'UTC', keyboard: 'us', language: 'en_US.UTF-8' })).rejects.toThrow(/first boot/);
  });

  it('first boot makes the account and asks for a reboot', async () => {
    resetMockSetup('first-boot');
    await expect(
      createFirstBootAccount({ account: request().account, timezone: 'UTC', keyboard: 'us', language: 'en_US.UTF-8' })
    ).resolves.toBeUndefined();
  });

  it('an install walks every step in order, with progress rising to a finish', async () => {
    vi.useFakeTimers();
    const events: SetupProgressEvent[] = [];
    const finished: Array<{ ok: boolean; error: string }> = [];
    const off = [onSetupProgress((e) => events.push(e)), onSetupFinished((e) => finished.push(e))];
    await startInstall(request({ encryption: { passphrase: 'a long passphrase' } }));
    await expect(startInstall(request())).rejects.toThrow(/already running/);
    await vi.advanceTimersByTimeAsync(MOCK_SETUP_INSTALL_MS + 50);
    expect([...new Set(events.map((e) => e.step))]).toEqual([...SETUP_STEPS]);
    const progress = events.map((e) => e.progress);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(progress.at(-1)).toBe(1);
    expect(finished).toEqual([{ ok: true, error: '' }]);
    off.forEach((f) => f());
  });

  it('without encryption the encrypting step is skipped', async () => {
    vi.useFakeTimers();
    const steps = new Set<string>();
    const off = onSetupProgress((e) => steps.add(e.step));
    await startInstall(request());
    await vi.advanceTimersByTimeAsync(MOCK_SETUP_INSTALL_MS + 50);
    expect(steps.has('encrypting')).toBe(false);
    expect(steps.size).toBe(SETUP_STEPS.length - 1);
    off();
  });
});

describe('strictness and helpers', () => {
  it('a refused call is never turned into mock success', async () => {
    const spy = vi.spyOn(echoClient, 'callMethodStrict').mockRejectedValue(new Error('Method failed: capability denied'));
    await expect(startInstall(request())).rejects.toThrow(/capability denied/);
    await expect(listSetupDisks()).rejects.toThrow();
    expect(await getSetupMode()).toBeNull();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('an {ok:false} answer rejects with its text', async () => {
    const spy = vi.spyOn(echoClient, 'callMethodStrict').mockResolvedValue({ ok: false, error: 'the disk went away' });
    await expect(startInstall(request())).rejects.toThrow('the disk went away');
    spy.mockRestore();
  });

  it('setupErrorText strips the bridge prefix and never answers empty', () => {
    expect(setupErrorText(new Error('Method failed: the disk went away'))).toBe('the disk went away');
    expect(setupErrorText(undefined)).toBe('Installation failed.');
  });

  it('deriveUserName makes a valid login from a full name', () => {
    expect(deriveUserName('Ada Lovelace')).toBe('ada');
    expect(deriveUserName('  José Núñez')).toBe('jose');
    expect(deriveUserName('3rd Person')).toBe('rd');
    expect(deriveUserName('日本')).toBe('');
  });
});
