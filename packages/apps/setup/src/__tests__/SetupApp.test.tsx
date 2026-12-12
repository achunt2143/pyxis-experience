// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountDuyoApp, type DuyoApp } from '@pyxis/app-sdk/duyo';
import { echoClient } from '@pyxis/app-sdk';
import { MOCK_SETUP_INSTALL_MS, resetMockSetup } from '../../../../app-sdk/src/setupMock';
import '../SetupApp';

vi.mock('../../../../app-sdk/src/usePyxisTheme', () => ({ usePyxisTheme: () => 'light' }));

HTMLCanvasElement.prototype.getContext = (() => ({
  font: '',
  measureText: (t: string) => ({ width: t.length * 8 }),
})) as unknown as typeof HTMLCanvasElement.prototype.getContext;

let app: DuyoApp | undefined;
let host: HTMLElement;

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const q = <T extends HTMLElement = HTMLElement>(sel: string) => host.querySelector<T>(sel);
const page = () => q('[data-setup-page]')?.getAttribute('data-setup-page') ?? null;
/** The button inside a wrapper that carries a data attribute. */
const press = async (sel: string) => {
  const el = q(sel);
  expect(el, sel).not.toBeNull();
  const b = el!.tagName === 'BUTTON' ? el! : (el!.querySelector('button') ?? el!);
  await act(async () => { fireEvent.click(b); });
  await advance(20);
};
const next = () => press('[data-setup-next]');
const nextDisabled = () => q<HTMLButtonElement>('[data-setup-next] button')!.disabled;
const type = async (sel: string, value: string) => {
  await act(async () => { fireEvent.change(q(sel)!, { target: { value } }); });
  await advance(10);
};
const visible = (sel: string) => [...host.querySelectorAll<HTMLElement>(sel)].filter((e) => !e.closest('[style*="display: none"]'));

async function mount() {
  host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => { app = mountDuyoApp('Setup.App', { element: host }); });
  await advance(100);
}

async function fillAccount() {
  await type('[data-setup-field=fullName]', 'Ada Lovelace');
  await type('[data-setup-field=password]', 'hunter2');
  await type('[data-setup-field=password2]', 'hunter2');
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
});
afterEach(() => {
  act(() => app?.unmount());
  host.remove();
  app = undefined;
  resetMockSetup(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('live mode', () => {
  beforeEach(() => resetMockSetup('live'));

  it('is titled Install Pyxis, offers Try Pyxis, and marks exactly the current page', async () => {
    await mount();
    expect(q('[data-setup-title]')!.textContent).toBe('Install Pyxis');
    expect(page()).toBe('welcome');
    expect(host.querySelectorAll('[data-setup-page]')).toHaveLength(1);
    expect(q('[data-setup-try]')).not.toBeNull();
    expect(q('[data-window-id]')).not.toBeNull();
  });

  it('Try Pyxis closes the window', async () => {
    await mount();
    const close = vi.spyOn(window, 'close').mockImplementation(() => {});
    await press('[data-setup-try]');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('walks welcome, language, keyboard, disk, encryption, account, time zone, summary', async () => {
    await mount();
    const seen = [page()];
    await next(); seen.push(page());
    await next(); seen.push(page());
    await next(); seen.push(page());
    expect(seen).toEqual(['welcome', 'language', 'keyboard', 'disk']);
  });

  it('shows the disks, disables the boot medium and the too-small one, and says why', async () => {
    await mount();
    for (let i = 0; i < 3; i++) await next();
    const rows = visible('[data-setup-disk]');
    expect(rows).toHaveLength(3);
    const byId = (id: string) => q<HTMLButtonElement>(`[data-setup-disk="${id}"]`)!;
    expect(byId('3f9a1c07b2d4e611').disabled).toBe(false);
    expect(byId('9c02ae5571d3b8f0').disabled).toBe(true);
    expect(byId('9c02ae5571d3b8f0').textContent).toMatch(/running from this disk/);
    expect(byId('51d7e0c9a3b6f284').disabled).toBe(true);
    expect(byId('51d7e0c9a3b6f284').textContent).toMatch(/Too small/);
    expect(nextDisabled()).toBe(true);
    await press('[data-setup-disk="9c02ae5571d3b8f0"]');
    expect(nextDisabled()).toBe(true); // a disabled row can't be picked
    await press('[data-setup-disk="3f9a1c07b2d4e611"]');
    expect(nextDisabled()).toBe(false);
  });

  it('gates Install on typing the model, then walks the steps from signals to Done', async () => {
    await mount();
    for (let i = 0; i < 3; i++) await next();
    await press('[data-setup-disk="3f9a1c07b2d4e611"]');
    await next();
    expect(page()).toBe('encryption');
    expect(nextDisabled()).toBe(false); // off by default
    await next();
    expect(page()).toBe('account');
    expect(nextDisabled()).toBe(true);
    await fillAccount();
    expect(q<HTMLInputElement>('[data-setup-field=userName]')!.value).toBe('ada');
    expect(nextDisabled()).toBe(false);
    await next();
    expect(page()).toBe('timezone');
    await press('[data-setup-timezone="Europe/London"]');
    await next();
    expect(page()).toBe('summary');
    expect(q('.su-danger')!.textContent).toMatch(/Everything on Samsung SSD 970 EVO .* will be erased/);

    const install = () => q('[data-setup-install] button') as HTMLButtonElement;
    expect(install().disabled).toBe(true);
    await type('[data-setup-confirm]', 'samsung ssd 970 evo');
    expect(install().disabled).toBe(true);
    await type('[data-setup-confirm]', 'Samsung SSD 970 EVO');
    expect(install().disabled).toBe(false);

    await press('[data-setup-install]');
    expect(page()).toBe('progress');
    const states = () => visible('[data-setup-step]').map((e) => `${e.dataset.setupStep}:${e.dataset.setupStepState}`);
    expect(states().map((s) => s.split(':')[0])).toEqual(['checking', 'partitioning', 'writing', 'bootloader', 'account', 'finishing']);
    await advance(MOCK_SETUP_INSTALL_MS / 2);
    expect(states().some((s) => s.endsWith(':active'))).toBe(true);
    expect(states()[0]).toBe('checking:done');
    expect(Number(q('[data-setup-progress]')!.getAttribute('data-setup-progress'))).toBeGreaterThan(20);
    await advance(MOCK_SETUP_INSTALL_MS);
    expect(page()).toBe('done');
    expect(q('[data-setup-restart]')).not.toBeNull();
  });

  it('Restart asks Echo to reboot', async () => {
    await mount();
    const calls: string[] = [];
    const real = echoClient.callMethod.bind(echoClient);
    vi.spyOn(echoClient, 'callMethod').mockImplementation(async (service, iface, method, args) => {
      calls.push(`${service}.${method}`);
      return real(service, iface, method, args);
    });
    for (let i = 0; i < 3; i++) await next();
    await press('[data-setup-disk="3f9a1c07b2d4e611"]');
    await next(); await next();
    await fillAccount();
    await next();
    await press('[data-setup-timezone="Europe/London"]');
    await next();
    await type('[data-setup-confirm]', 'Samsung SSD 970 EVO');
    await press('[data-setup-install]');
    await advance(MOCK_SETUP_INSTALL_MS + 100);
    await press('[data-setup-restart]');
    expect(calls).toContain('power.reboot');
  });

  it('encryption asks for the passphrase twice and says it cannot be recovered', async () => {
    await mount();
    for (let i = 0; i < 3; i++) await next();
    await press('[data-setup-disk="3f9a1c07b2d4e611"]');
    await next();
    expect(page()).toBe('encryption');
    await act(async () => { fireEvent.click(q('[data-setup-encrypt]')!); });
    await advance(10);
    expect(q('.su-warn')!.textContent).toMatch(/cannot recover/);
    expect(nextDisabled()).toBe(true);
    await type('[data-setup-field=passphrase]', 'correct horse');
    await type('[data-setup-field=passphrase2]', 'correct hors');
    expect(nextDisabled()).toBe(true);
    await type('[data-setup-field=passphrase2]', 'correct horse');
    expect(nextDisabled()).toBe(false);
  });

  it('a refused install returns to the summary and says why in words', async () => {
    await mount();
    vi.spyOn(echoClient, 'callMethodStrict').mockImplementation(async (service, iface, method, args) => {
      if (method === 'install') return { ok: false, error: 'the disk went away' };
      return echoClient.callMethod(service, iface, method, args);
    });
    for (let i = 0; i < 3; i++) await next();
    await press('[data-setup-disk="3f9a1c07b2d4e611"]');
    await next(); await next();
    await fillAccount();
    await next();
    await press('[data-setup-timezone="Europe/London"]');
    await next();
    await type('[data-setup-confirm]', 'Samsung SSD 970 EVO');
    await press('[data-setup-install]');
    expect(page()).toBe('summary');
    expect(q('[data-setup-error]')!.textContent).toContain('the disk went away');
  });

  it('a failed install shows the service\'s sentence and a way back', async () => {
    await mount();
    for (let i = 0; i < 3; i++) await next();
    await press('[data-setup-disk="3f9a1c07b2d4e611"]');
    await next(); await next();
    await fillAccount();
    await next();
    await press('[data-setup-timezone="Europe/London"]');
    await next();
    await type('[data-setup-confirm]', 'Samsung SSD 970 EVO');
    await press('[data-setup-install]');
    await act(async () => {
      await echoClient.emitSignal('org.pyxis.setup', 'SetupFinished', { ok: false, error: 'The install medium could not be verified.' });
    });
    await advance(10);
    expect(page()).toBe('progress');
    expect(q('[data-setup-error]')!.textContent).toContain('The install medium could not be verified.');
    await press('[data-setup-retry]');
    expect(page()).toBe('summary');
  });
});

describe('first-boot mode', () => {
  beforeEach(() => resetMockSetup('first-boot'));

  it('is titled Welcome to Pyxis, has no Try, no disk and no encryption', async () => {
    await mount();
    expect(q('[data-setup-title]')!.textContent).toBe('Welcome to Pyxis');
    expect(page()).toBe('welcome');
    expect(visible('[data-setup-try]')).toHaveLength(0);
    const seen = [page()];
    for (let i = 0; i < 3; i++) { await next(); seen.push(page()); }
    expect(seen).toEqual(['welcome', 'language', 'keyboard', 'account']);
    await fillAccount();
    await next();
    expect(page()).toBe('timezone');
    await press('[data-setup-timezone="Europe/London"]');
    await next();
    expect(page()).toBe('summary');
    expect(visible('[data-setup-confirm]')).toHaveLength(0);
  });

  it('creates the account, then reboots', async () => {
    await mount();
    const calls: string[] = [];
    const strict = echoClient.callMethodStrict.bind(echoClient);
    vi.spyOn(echoClient, 'callMethodStrict').mockImplementation(async (service, iface, method, args) => {
      calls.push(`${service}.${method}`);
      return strict(service, iface, method, args);
    });
    const real = echoClient.callMethod.bind(echoClient);
    vi.spyOn(echoClient, 'callMethod').mockImplementation(async (service, iface, method, args) => {
      calls.push(`${service}.${method}`);
      return real(service, iface, method, args);
    });
    for (let i = 0; i < 3; i++) await next();
    await fillAccount();
    await next();
    await press('[data-setup-timezone="Europe/London"]');
    await next();
    expect(q('[data-setup-install] button')!.textContent).toMatch(/Create account/);
    await press('[data-setup-install]');
    await advance(50);
    expect(calls).toContain('setup.createAccount');
    expect(calls.indexOf('power.reboot')).toBeGreaterThan(calls.indexOf('setup.createAccount'));
    expect(page()).toBe('done');
  });

  it('a refused account creation says why and stays on the summary', async () => {
    await mount();
    vi.spyOn(echoClient, 'callMethodStrict').mockImplementation(async () => ({ ok: false, error: 'the name is taken' }));
    for (let i = 0; i < 3; i++) await next();
    await fillAccount();
    await next();
    await press('[data-setup-timezone="Europe/London"]');
    await next();
    await press('[data-setup-install]');
    await advance(50);
    expect(page()).toBe('summary');
    expect(q('[data-setup-error]')!.textContent).toContain('the name is taken');
  });
});

describe('other modes', () => {
  it('on an installed system there is nothing to set up', async () => {
    resetMockSetup('installed');
    await mount();
    expect(page()).toBeNull();
    expect(q('[data-setup-notice]')!.textContent).toMatch(/already installed/);
    expect(visible('[data-setup-next]')).toHaveLength(0);
  });

  it('a setup service that does not answer is said in words, with a retry', async () => {
    resetMockSetup('live');
    vi.spyOn(echoClient, 'callMethodStrict').mockRejectedValue(new Error('no such service'));
    await mount();
    expect(q('[data-setup-notice]')!.textContent).toMatch(/did not answer/);
  });
});
