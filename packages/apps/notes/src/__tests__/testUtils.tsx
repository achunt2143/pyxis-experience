// Shared by the Notes tests: a mounted app over an in-memory store, and DOM finders.
import { act, fireEvent } from '@testing-library/react';
import { mountDuyoApp, type DuyoApp } from '@pyxis/app-sdk/duyo';
import type { Note } from '../model';
import '../NotesApp';

/** remochi's Button measures its label on a canvas, which jsdom has no 2d context for. */
export function stubCanvas() {
  HTMLCanvasElement.prototype.getContext = (() => ({
    font: '',
    measureText: (text: string) => ({ width: text.length * 8 }),
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}

/** jsdom lays out nothing, and a 0 px stack is the narrow, one-pane layout. */
export function stubWidth(width = 1280) {
  HTMLElement.prototype.getBoundingClientRect = () => new DOMRect(0, 0, width, 800);
}

export const storage = {
  /** What `loadAppData` answers: a notes document (the shape on disk). */
  doc: { notes: [] as Note[] },
  /** Every document `saveAppData` was given, in order. */
  saves: [] as Array<{ notes: Note[] }>,
  /** Boolean returned by mocked `saveAppData`. */
  saveResult: true,
};

export function seedNote(i: number, over: Partial<Note> = {}): Note {
  const categories = ['Personal', 'Work', 'Ideas', 'General'];
  return {
    id: `n${i}`,
    title: `Note number ${i}`,
    body: `# Heading ${i}\n${'lorem ipsum dolor sit amet '.repeat(12)}`,
    pinned: false,
    category: categories[i % 4],
    updatedAt: Date.now() - i * 60_000,
    ...over,
  };
}

export interface Mounted {
  app: DuyoApp;
  host: HTMLElement;
  unmount(): void;
}

/** Mounts Notes over `notes` and lets the load land. */
export async function mountNotes(notes: Note[]): Promise<Mounted> {
  storage.doc = { notes: structuredClone(notes) };
  storage.saves = [];
  storage.saveResult = true;
  const host = document.createElement('div');
  document.body.appendChild(host);
  let app!: DuyoApp;
  await act(async () => {
    app = mountDuyoApp('Notes.App', { element: host });
  });
  await act(async () => {}); // the load's promise
  return {
    app,
    host,
    unmount: () => {
      act(() => app.unmount());
      host.remove();
    },
  };
}

export const $ = (host: HTMLElement, selector: string) => host.querySelector<HTMLElement>(selector);
export const $$ = (host: HTMLElement, selector: string) => [...host.querySelectorAll<HTMLElement>(selector)];

export const rows = (host: HTMLElement) => $$(host, '.notes-row');
export const rowTitles = (host: HTMLElement) => rows(host).map((r) => $(r, '.notes-title')!.textContent);
export const titleInput = (host: HTMLElement) => $(host, 'textarea[aria-label="Note title"]') as HTMLTextAreaElement;
export const bodyArea = (host: HTMLElement) => $(host, 'textarea[aria-label="Note body"]') as HTMLTextAreaElement;
export const searchInput = (host: HTMLElement) => $(host, 'input[aria-label="Search notes…"]') as HTMLInputElement;
export const place = (host: HTMLElement, id: string) => $(host, `[data-place="${id}"]`)!;
export const count = (host: HTMLElement, id: string) => $(place(host, id), '.px-row-count')!.textContent;
export const openRow = (host: HTMLElement) => rows(host).find((r) => r.getAttribute('aria-current') === 'true');
/** A button by its label; caps Buttons carry their brackets in the text. */
export const button = (host: HTMLElement, label: string) =>
  $$(host, 'button').filter((b) => b.textContent === label || b.textContent === `(${label})`).at(-1)!;
/** Opens the Note menu and picks a row. Timers must be fake, or `settle` wait for one. */
export async function menu(host: HTMLElement, label: string, settle: () => Promise<void>) {
  click(button(host, 'Note'));
  await settle();
  click($$(document.body, '[role="menuitem"]').find((row) => row.textContent === label)!);
}

export const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(() => {
    fireEvent.change(el, { target: { value } });
  });
export const click = (el: HTMLElement) =>
  act(() => {
    fireEvent.click(el);
  });
