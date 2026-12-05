// Shared by the Files tests: a mounted app over a fake filesystem service, and DOM finders.
import { act, fireEvent } from '@testing-library/react';
import { vi } from 'vitest';
import { echoClient, type StoragePartition } from '@pyxis/app-sdk';
import { mountDuyoApp, type DuyoApp } from '@pyxis/app-sdk/duyo';
import { islandPack } from '../islands';
import { getParentPath, isPathOrDescendant, type FsEntry } from '../model';
import '../FilesApp';

/** remochi's Button measures its label on a canvas, which jsdom has no 2d context for. */
export function stubCanvas() {
  HTMLCanvasElement.prototype.getContext = (() => ({
    font: '',
    measureText: (text: string) => ({ width: text.length * 8 }),
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}

/**
 * jsdom measures every element as 0 wide, which Remochi's stack reads as narrow: one pane, the
 * others not drawn. The tests default to a wide window; `setWidth(400)` makes it narrow.
 */
let stackWidth = 1024;
export const setWidth = (width: number) => {
  stackWidth = width;
};
export const resetWidth = () => setWidth(1024);
const realRect = HTMLElement.prototype.getBoundingClientRect;
HTMLElement.prototype.getBoundingClientRect = function () {
  const rect = realRect.call(this);
  if (this.getAttribute('aria-roledescription') !== 'stacked panels') return rect;
  return { x: 0, y: 0, top: 0, left: 0, bottom: 0, height: 0, width: stackWidth, right: stackWidth, toJSON: () => ({}) } as DOMRect;
};

export const dir = (path: string, size = 0): FsEntry => entry(path, { isDirectory: true, isFile: false, size });
export const file = (path: string, size = 100): FsEntry => entry(path, { size });
function entry(path: string, over: Partial<FsEntry>): FsEntry {
  return {
    name: path.split('/').pop()!,
    path,
    isFile: true,
    isDirectory: false,
    isSymlink: false,
    size: 0,
    ...over,
  };
}

export interface Call {
  method: string;
  args: Record<string, unknown>;
}

/** The fake service: listings by path, file contents by path, every call recorded. */
export const fake = {
  dirs: {} as Record<string, FsEntry[]>,
  files: {} as Record<string, string>,
  calls: [] as Call[],
  /** Methods that answer `{ error }`, by method name. */
  failing: {} as Record<string, string>,
  /** Resolves a readDirectory later: path -> release function. */
  held: {} as Record<string, () => void>,
  hold: new Set<string>(),
  /** Optional partitions returned by deviceInfo.getStorageInfo. */
  storage: null as StoragePartition[] | null,
};

export function resetFake(dirs: Record<string, FsEntry[]>) {
  fake.dirs = structuredClone(dirs);
  fake.files = {};
  fake.calls = [];
  fake.failing = {};
  fake.held = {};
  fake.hold = new Set();
  fake.storage = null;
}

export const callsOf = (method: string) => fake.calls.filter((c) => c.method === method);

export function installFake() {
  vi.spyOn(echoClient, 'callMethod').mockImplementation(async (service, iface, method, args = {}) => {
    if (service === 'deviceInfo' && iface === 'org.pyxis.deviceInfo' && method === 'getStorageInfo') {
      if (!fake.storage) throw new Error('storage unavailable');
      return { partitions: structuredClone(fake.storage) };
    }
    if (service !== 'filesystem' || iface !== 'org.pyxis.filesystem') throw new Error(`unexpected call ${service}.${method}`);
    fake.calls.push({ method, args });
    if (fake.failing[method]) return { error: fake.failing[method] };
    const path = String(args['path'] ?? '');
    switch (method) {
      case 'readDirectory':
        if (fake.hold.has(path)) await new Promise<void>((resolve) => (fake.held[path] = resolve));
        return fake.dirs[path] ? { entries: structuredClone(fake.dirs[path]) } : { error: `No such directory: ${path}` };
      case 'stat':
        return { size: 1234, permissions: 'rw-r--r--', modified: 1_700_000_000 };
      case 'readFile':
        return { content: fake.files[path] ?? '' };
      case 'createDirectory': {
        const parent = getParentPath(path);
        fake.dirs[parent]?.push(dir(path));
        fake.dirs[path] = fake.dirs[path] ?? [];
        return { success: true };
      }
      case 'move': {
        const from = String(args['source']);
        const to = String(args['destination']);
        const parent = getParentPath(from);
        const moved = (fake.dirs[parent] ?? []).find((e) => e.path === from);
        fake.dirs[parent] = (fake.dirs[parent] ?? []).map((e) =>
          e.path === from ? { ...e, path: to, name: to.split('/').pop()! } : e
        );
        if (moved?.isDirectory) {
          for (const key of Object.keys(fake.dirs)) {
            if (isPathOrDescendant(key, from)) {
              const nextKey = to + key.slice(from.length);
              fake.dirs[nextKey] = (fake.dirs[key] ?? []).map((e) => ({
                ...e,
                path: to + e.path.slice(from.length),
              }));
              delete fake.dirs[key];
            }
          }
        }
        return { success: true };
      }
      case 'deleteFile':
      case 'deleteDirectory': {
        const parent = getParentPath(path);
        fake.dirs[parent] = (fake.dirs[parent] ?? []).filter((e) => e.path !== path);
        if (method === 'deleteDirectory') {
          for (const key of Object.keys(fake.dirs)) {
            if (isPathOrDescendant(key, path)) delete fake.dirs[key];
          }
        }
        return { success: true };
      }
      default:
        return { error: `unknown method ${method}` };
    }
  });
}

export interface Mounted {
  app: DuyoApp;
  host: HTMLElement;
  unmount(): void;
}

/** Mounts Files over the fake filesystem and lets the first listing land. */
export async function mountFiles(): Promise<Mounted> {
  const host = document.createElement('div');
  document.body.appendChild(host);
  let app!: DuyoApp;
  await act(async () => {
    app = mountDuyoApp('Files.App', { element: host, packs: [islandPack()] });
  });
  await flush();
  return {
    app,
    host,
    unmount: () => {
      act(() => app.unmount());
      host.remove();
    },
  };
}

export const flush = () => act(async () => {});

export const $ = (host: ParentNode, selector: string) => host.querySelector<HTMLElement>(selector);
export const $$ = (host: ParentNode, selector: string) => [...host.querySelectorAll<HTMLElement>(selector)];

export const entryNames = (host: HTMLElement) => $$(host, '.files-entry-name').map((e) => e.textContent);
export const entryRow = (host: HTMLElement, path: string) => $(host, `.files-entry[data-path="${path}"]`)!;
export const crumbs = (host: HTMLElement) => $$(host, '.files-crumb').map((e) => e.textContent);
export const status = (host: HTMLElement) =>
  $$(host, 'span').find((s) => /^\d+ items?/.test(s.textContent ?? ''))?.textContent ?? '';
export const buttonText = (host: ParentNode, text: string) =>
  ([...host.querySelectorAll('button')] as HTMLButtonElement[]).find(
    // remochi 0.4 draws a button's "( )" caps as text.
    (b) => b.textContent?.trim().replace(/^\(\s*|\s*\)$/g, '') === text
  );
export const searchInput = (host: HTMLElement) => $(host, 'input[placeholder="Search…"]') as HTMLInputElement;
/** remochi draws every Dialog, closed ones too (hidden by `aria-hidden`); this is the open one. */
export const openDialog = (title?: string): HTMLElement | undefined =>
  $$(document.body, '[role="dialog"]').find(
    (d) => d.parentElement?.getAttribute('aria-hidden') === 'false' && (!title || d.textContent?.includes(title))
  );
export const dialogButton = (text: string, title?: string) => {
  const dialog = openDialog(title);
  return dialog ? buttonText(dialog.parentElement!, text) : undefined;
};
/** The name field of the open dialog, or null when none is open. */
export const nameInput = (placeholder: string) =>
  openDialog()?.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`) ?? null;

/** The open popup's actions (a Go or View menu, or an entry's menu), in order; none when no popup is open. */
const popupButtons = () => $$(document.body, '.mochi-contextual-popup button');
const capLabel = (b: HTMLElement) => b.textContent?.trim().replace(/^\(\s*|\s*\)$/g, '');
export const menuLabels = () => popupButtons().map(capLabel);
const waitFor = async (pred: () => unknown, maxMs = 1000) => {
  const deadline = Date.now() + maxMs;
  while (!pred() && Date.now() < deadline) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
};
/** Opens the menu behind the bottom button labelled `aria-label` (Go menu, View menu) and returns its items. */
export async function openMenu(host: ParentNode, button: 'Go menu' | 'View menu'): Promise<string[]> {
  await click($(host, `button[aria-label="${button}"]`));
  await waitFor(() => popupButtons().length > 0);
  return menuLabels() as string[];
}
/** Opens the menu, reads its items and puts it away again (a click outside closes a popup). */
export async function peekMenu(host: ParentNode, button: 'Go menu' | 'View menu'): Promise<string[]> {
  const labels = await openMenu(host, button);
  await click(document.body);
  await waitFor(() => popupButtons().length === 0);
  return labels;
}
/** Picks `label` from the Go or View menu. */
export async function chooseFromMenu(host: ParentNode, button: 'Go menu' | 'View menu', label: string) {
  await openMenu(host, button);
  const item = popupButtons().find((b) => capLabel(b) === label);
  if (!item) throw new Error(`no "${label}" in the ${button}: ${menuLabels().join(', ')}`);
  await click(item);
  await flush();
}

export const click = (el: HTMLElement | null | undefined) =>
  act(() => {
    fireEvent.click(el!);
  });
export const rightClick = (el: HTMLElement) =>
  act(() => {
    fireEvent.contextMenu(el);
  });
export const type = (el: HTMLInputElement, value: string) =>
  act(() => {
    fireEvent.change(el, { target: { value } });
  });
export const press = (el: HTMLElement | Document, key: string, init: KeyboardEventInit = {}) =>
  act(() => {
    fireEvent.keyDown(el, { key, ...init });
  });

/** Whether an element is drawn: no ancestor is `display: none` (a `showing: false` Duyo control). */
export function shown(el: HTMLElement | null | undefined): boolean {
  for (let node: HTMLElement | null | undefined = el; node; node = node.parentElement) {
    if (node.style.display === 'none') return false;
  }
  return !!el;
}
