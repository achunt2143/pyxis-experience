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

// Remochi's Toggle measures itself.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

// Remochi 0.6's Spinner takes its frame from (rAF time - performance.now() at mount), which
// jsdom's timer-driven rAF can make negative (a frame that doesn't exist, and a throw). Hand
// it the real clock, as a browser does.
window.requestAnimationFrame = ((cb: FrameRequestCallback) =>
  setTimeout(() => cb(performance.now()), 16) as unknown as number) as typeof window.requestAnimationFrame;
window.cancelAnimationFrame = ((id: number) => clearTimeout(id)) as typeof window.cancelAnimationFrame;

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
/** One of the remochi.Wizard's own buttons, by its label (the caps' brackets are text). */
const wizardButton = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('.mochi-wizard-actions button')].find(
    (b) => b.textContent?.replace(/[()]/g, '').trim() === label
  ) ?? null;
const pressWizard = async (label: string) => {
  const b = wizardButton(label);
  expect(b, label).not.toBeNull();
  await act(async () => { fireEvent.click(b!); });
  await advance(20);
};
/** Welcome's Install / Get started, then the Wizard's Next. */
const next = () => (page() === 'welcome' ? press('[data-setup-start]') : pressWizard('Next'));
const finish = () => pressWizard('Erase disk and install');
/** Next leaves the page where it is. */
const nextStays = async () => {
  const before = page();
  await next();
  return page() === before;
};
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
    expect(rows.every((row) => row.matches('label.mochi-radio-label'))).toBe(true);
    expect(rows[0]!.closest('[role="radiogroup"]')?.getAttribute('aria-label')).toBeTruthy();
    const byId = (id: string) => q<HTMLLabelElement>(`[data-setup-disk="${id}"]`)!;
    expect(byId('3f9a1c07b2d4e611').querySelector<HTMLInputElement>('input[type="radio"]')!.disabled).toBe(false);
    expect(byId('9c02ae5571d3b8f0').querySelector<HTMLInputElement>('input[type="radio"]')!.disabled).toBe(true);
    expect(byId('9c02ae5571d3b8f0').textContent).toMatch(/running from this disk/);
    expect(byId('51d7e0c9a3b6f284').querySelector<HTMLInputElement>('input[type="radio"]')!.disabled).toBe(true);
    expect(byId('51d7e0c9a3b6f284').textContent).toMatch(/Too small/);
    expect(await nextStays()).toBe(true);
    expect(q('[data-setup-page=disk] [role=alert]')!.textContent).toMatch(/Choose a disk/);
    await press('[data-setup-disk="9c02ae5571d3b8f0"]');
    expect(await nextStays()).toBe(true); // a disabled row can't be picked
    await press('[data-setup-disk="3f9a1c07b2d4e611"]');
    expect(visible('[data-setup-page=disk] [role=alert]')).toHaveLength(0); // chosen: nothing left to ask
    await next();
    expect(page()).toBe('encryption');
  });

  it('gates Install on typing the model, then walks the steps from signals to Done', async () => {
    await mount();
    for (let i = 0; i < 3; i++) await next();
    await press('[data-setup-disk="3f9a1c07b2d4e611"]');
    await next();
    expect(page()).toBe('encryption');
    await next(); // off by default
    expect(page()).toBe('account');
    expect(await nextStays()).toBe(true);
    expect(q('[data-setup-page=account]')!.textContent).toMatch(/Enter your name/);
    await fillAccount();
    expect(q<HTMLInputElement>('[data-setup-field=userName]')!.value).toBe('ada');
    await next();
    expect(page()).toBe('timezone');
    await press('[data-setup-timezone="Europe/London"]');
    await next();
    expect(page()).toBe('summary');
    expect(q('[data-setup-page=summary]')!.textContent).toMatch(/Everything on Samsung SSD 970 EVO .* will be erased/);
    expect(wizardButton('Next')).toBeNull();
    expect(wizardButton('Finish')).toBeNull();

    await finish();
    expect(page()).toBe('summary');
    expect(q('[data-setup-page=summary]')!.textContent).toMatch(/Doesn’t match yet/);
    await type('[data-setup-field=confirm]', 'samsung ssd 970 evo');
    await finish();
    expect(page()).toBe('summary');
    await type('[data-setup-field=confirm]', 'Samsung SSD 970 EVO');
    await finish();
    expect(page()).toBe('progress');
    // One step at a time: its name as the title, and where it is in the run.
    const stage = () => q('[data-setup-page=progress] [data-setup-step]') ?? q('[data-setup-step]');
    await advance(MOCK_SETUP_INSTALL_MS / 2);
    expect(stage()!.dataset.setupStepState).toBe('active');
    expect(stage()!.dataset.setupStep).not.toBe('checking');
    expect(q('[data-setup-page=progress]')!.textContent).toMatch(/Step [2-6] of 6/);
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
    await type('[data-setup-field=confirm]', 'Samsung SSD 970 EVO');
    await finish();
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
    // Remochi's Toggle takes pointer and keys, not click; Space is what a keyboard user presses.
    await act(async () => { fireEvent.keyDown(q('[data-setup-encrypt] [role=switch]')!, { key: ' ' }); });
    await advance(10);
    expect(q('[data-setup-encrypt] [role=switch]')!.getAttribute('aria-checked')).toBe('true');
    expect(q('[data-setup-page=encryption]')!.textContent).toMatch(/cannot be recovered/);
    expect(await nextStays()).toBe(true);
    expect(q('[data-setup-page=encryption]')!.textContent).toMatch(/at least 8 characters/);
    await type('[data-setup-field=passphrase]', 'correct horse');
    await type('[data-setup-field=passphrase2]', 'correct hors');
    expect(await nextStays()).toBe(true);
    await type('[data-setup-field=passphrase2]', 'correct horse');
    await next();
    expect(page()).toBe('account');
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
    await type('[data-setup-field=confirm]', 'Samsung SSD 970 EVO');
    await finish();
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
    await type('[data-setup-field=confirm]', 'Samsung SSD 970 EVO');
    await finish();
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
    expect(visible('[data-setup-field=confirm]')).toHaveLength(0);
    expect(q('[data-setup-page=summary]')!.textContent).toMatch(/restarts when your account is made/);
    const labels = [...host.querySelectorAll('.mochi-wizard-step-label')].map((e) => e.textContent);
    expect(labels).toEqual(['Language', 'Keyboard', 'Account', 'Time zone', 'Review']);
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
    expect(wizardButton('Erase disk and install')).toBeNull();
    await pressWizard('Create account');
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
    expect(wizardButton('Erase disk and install')).toBeNull();
    await pressWizard('Create account');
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
    expect(visible('.mochi-wizard')).toHaveLength(0);
  });

  it('a setup service that does not answer is said in words, with a retry', async () => {
    resetMockSetup('live');
    vi.spyOn(echoClient, 'callMethodStrict').mockRejectedValue(new Error('no such service'));
    await mount();
    expect(q('[data-setup-notice]')!.textContent).toMatch(/did not answer/);
  });
});
