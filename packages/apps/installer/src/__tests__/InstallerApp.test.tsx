// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountDuyoApp, type DuyoApp } from '@pyxis/app-sdk/duyo';
import { echoClient } from '@pyxis/app-sdk';
import '../InstallerApp';

vi.mock('../../../../app-sdk/src/usePyxisTheme', () => ({ usePyxisTheme: () => 'light' }));

HTMLCanvasElement.prototype.getContext = (() => ({
  font: '',
  measureText: (t: string) => ({ width: t.length * 8 }),
})) as unknown as typeof HTMLCanvasElement.prototype.getContext;

let app: DuyoApp | undefined;
let host: HTMLElement;

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
// A dialog is drawn outside the app's own element.
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => !el.closest('[style*="display: none"]'));
function visibleText(el: Node): string {
  if (el.nodeType === Node.TEXT_NODE) return el.textContent ?? '';
  if (el instanceof HTMLElement && el.style.display === 'none') return '';
  return [...el.childNodes].map(visibleText).join(' ');
}
const text = () => visibleText(document.body).replace(/\s+/g, ' ');
// A closed dialog's buttons are still in the page: those are looked up in the dialog.
const button = (label: string) => $$('button').find((b) => !b.closest('.mochi-dialog') && b.textContent!.replace(/[()]/g, '').trim() === label) as HTMLButtonElement;
const click = async (el: Element) => { act(() => { fireEvent.click(el); }); await advance(20); };
const row = (name: string) => $$('.inst-package').find((r) => r.getAttribute('aria-label')!.startsWith(name))!;
const search = () => host.querySelector<HTMLInputElement>('input[aria-label="Search"]')!;
const key = (k: string, more = {}) => act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...more })); });
const steps = () => $$('.inst-step').map((s) => visibleText(s).replace(/\s+/g, ' ').trim().split(' ').at(-1));

async function mount() {
  host = document.createElement('div');
  document.body.appendChild(host);
  await act(async () => { app = mountDuyoApp('Installer.App', { element: host }); });
  await advance(50);
}
/** Echo with some calls answered by the test. */
function echo(answers: Record<string, (args: unknown) => unknown> = {}) {
  const real = echoClient.callMethod.bind(echoClient);
  const spy = vi.spyOn(echoClient, 'callMethod').mockImplementation(async (service, iface, method, args) =>
    method in answers ? answers[method](args) : real(service, iface, method, args));
  return { count: (method: string) => spy.mock.calls.filter((c) => c[2] === method).length, spy };
}

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }));
afterEach(() => {
  act(() => app?.unmount());
  host.remove();
  app = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('Installer', () => {
  it('lists what was found in two sections and carries the window id', async () => {
    await mount();
    expect(host.querySelector('[data-window-id]')).not.toBeNull();
    expect(text()).toContain('3 packages · 1 installed');
    expect($$('.inst-package')).toHaveLength(3);
    expect(row('Notes').getAttribute('aria-label')).toBe('Notes, 0.1.0 · Pyxis Project, Installed, Update 0.2.0');
    expect(row('Weather').getAttribute('aria-label')).toBe('Weather, 1.0.0 · Example Corp, Available');
    expect(button('Install')).toBeUndefined();
  });

  it('opens a package with its permissions in words and Install at both places', async () => {
    await mount();
    await click(row('Weather'));
    expect(row('Weather').getAttribute('aria-current')).toBe('true');
    expect(text()).toMatch(/See network connections\s+Allowed/);
    expect(text()).toMatch(/Know your location\s+Not allowed/);
    expect($$('button[aria-label^="Open Install, Weather 1.0.0"]')).toHaveLength(1);
    expect(button('Remove')).toBeUndefined();
    await click(row('Notes'));
    expect(button('Update')).toBeDefined();
    expect(button('Remove')).toBeDefined();
    expect(button('Open')).toBeDefined();
  });

  it('installs step by step and arrives at Done by itself', async () => {
    await mount();
    const { count } = echo();
    await click(row('Weather'));
    await click(button('Install'));
    expect(steps()).toEqual(['Running', 'Waiting', 'Waiting']);
    await advance(700);
    expect(steps()).toEqual(['Done', 'Running', 'Waiting']);
    await advance(1200);
    expect(text()).toContain('Weather 1.0.0 installed');
    expect(text()).toContain('It is in the launcher.');
    expect(text()).toContain('Configuring weather');
    expect(count('Install')).toBe(1);
    const scans = count('ListAvailable');
    await click(button('Install another'));
    expect(count('ListAvailable')).toBeGreaterThan(scans);
    expect(text()).toContain('2 installed');
    expect($$('.inst-step')).toHaveLength(0);
  });

  it('installs from the panel waiting at the edge, and keeps everything behind it locked', async () => {
    await mount();
    const { count } = echo();
    await click(row('System Monitor'));
    await click($$('button[aria-label^="Open Install"]')[0]);
    expect(steps()[0]).toBe('Running');
    expect(host.querySelectorAll('.inst-locked').length).toBe(4);
    await click(row('Notes'));
    for (const back of $$('button[aria-label^="Back to"]')) await click(back);
    await key('f', { ctrlKey: true });
    expect(document.activeElement).not.toBe(search());
    expect(steps()[0]).toBe('Running');
    expect(count('Install')).toBe(1);
    await advance(2000);
    expect(text()).toContain('System Monitor 0.4.1 installed');
    expect(host.querySelectorAll('.inst-locked').length).toBe(0);
  });

  it('says why an install failed, once, and Retry finishes it', async () => {
    let fail = true;
    const real = echoClient.callMethod.bind(echoClient);
    echo({ Install: (args) => (fail ? { error: 'disk full' } : real('installer', 'org.pyxis.installer', 'Install', args as never)) });
    await mount();
    await click(row('Notes'));
    await click(button('Update'));
    const alerts = $$('[role="alert"]');
    expect(alerts).toHaveLength(1);
    expect(alerts[0].matches('[data-install-error]')).toBe(true);
    expect(alerts[0].textContent).toContain('disk full');
    expect(steps()).toEqual(['Failed', 'Waiting', 'Waiting']);
    fail = false;
    await click(host.querySelector('[data-install-retry]')!);
    await advance(2000);
    expect(text()).toContain('Notes 0.2.0 installed');
  });

  it('opens an app once however often it is pressed, and says when it could not', async () => {
    let answer!: (v: unknown) => void;
    const { count } = echo({ Launch: () => new Promise((r) => { answer = r; }) });
    await mount();
    await click(row('Notes'));
    await click(button('Open'));
    expect(button('Open').disabled).toBe(true);
    await click(button('Open'));
    expect(count('Launch')).toBe(1);
    await act(async () => { answer(null); });
    await advance(20);
    expect($$('[data-package-error]')[0].textContent).toBe('Could not open Notes.');
  });

  it('searches both sections, with Ctrl+F and Escape', async () => {
    await mount();
    await key('f', { ctrlKey: true });
    expect(document.activeElement).toBe(search());
    await act(async () => { fireEvent.change(search(), { target: { value: 'example' } }); });
    expect($$('.inst-package')).toHaveLength(2);
    await act(async () => { fireEvent.change(search(), { target: { value: 'zzz' } }); });
    expect(text()).toContain('No matches');
    await key('Escape');
    expect(search().value).toBe('');
    expect($$('.inst-package')).toHaveLength(3);
  });

  it('asks before removing, says when it could not, and goes back to the list when it did', async () => {
    let fail = true;
    const { count } = echo({ Remove: () => (fail ? { error: 'package locked' } : { package: 'notes' }) });
    await mount();
    await click(row('Notes'));
    await click(button('Remove'));
    const dialog = () => document.querySelector<HTMLElement>('.mochi-dialog')!;
    const inDialog = (label: string) => [...dialog().querySelectorAll('button')].find((b) => b.textContent!.includes(label))!;
    expect(visibleText(dialog())).toContain('and its data will be deleted for good.');
    await click(inDialog('Cancel'));
    expect(count('Remove')).toBe(0);
    await click(button('Remove'));
    await click(inDialog('Remove'));
    expect($$('[role="alert"]').map((a) => a.textContent)).toEqual(['Could not remove Notes.']);
    fail = false;
    await click(button('Remove'));
    await click(inDialog('Remove'));
    await advance(50);
    expect(count('Remove')).toBe(2);
    expect(button('Remove')).toBeUndefined();
  });
});
