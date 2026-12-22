// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatRelativeDate, groupStarts, listSummary, snippetOf, subline, type Note } from '../model';
import {
  $,
  $$,
  bodyArea,
  button,
  click,
  count,
  menu,
  mountNotes,
  openRow,
  place,
  rowTitles,
  rows,
  searchInput,
  seedNote,
  storage,
  stubCanvas,
  stubWidth,
  titleInput,
  type,
  type Mounted,
} from './testUtils';

// The store the app reads and writes, and the theme hook (it would start the Echo clock).
vi.mock('../../../../app-sdk/src/appStorage', () => ({
  loadAppData: async () => structuredClone(storage.doc),
  saveAppData: async (_store: string, data: { notes: Note[] }) => {
    storage.saves.push(structuredClone(data));
    return storage.saveResult;
  },
}));
vi.mock('../../../../app-sdk/src/usePyxisTheme', () => ({ usePyxisTheme: () => 'light' }));

stubCanvas();
beforeEach(() => stubWidth());

const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

let m: Mounted | undefined;
afterEach(() => {
  m?.unmount();
  m = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// n0 (Personal, newest), n1 Work, n2 Ideas, n3 General, n4 Personal, pinned n4.
const five = () => [0, 1, 2, 3, 4].map((i) => seedNote(i, i === 4 ? { pinned: true } : {}));

it('divides pinned notes, today and Earlier, and says nothing over a list that is all one', async () => {
  const words = () =>
    $$(m!.host, '.px-divider').filter((e) => !e.closest('[style*="display: none"]') && e.textContent).map((e) => e.textContent);
  m = await mountNotes(five());
  expect(new Set(words())).toEqual(new Set(['Pinned', 'Today']));
  click(place(m.host, 'Work'));
  expect(words()).toEqual([]);
  const now = new Date(2030, 0, 2, 9);
  const at = (id: number, day: number, pinned = false) => seedNote(id, { pinned, updatedAt: new Date(2030, 0, day, 8).getTime() });
  const starts = (notes: Note[], where = 'All') => [...groupStarts(notes, where, now)];
  expect(starts([at(0, 1, true), at(1, 2), at(2, 1)])).toEqual([[0, 'Pinned'], [1, 'Today'], [2, 'Earlier']]);
  expect(starts([at(0, 2, true), at(1, 1)])).toEqual([[0, 'Pinned'], [1, 'Earlier']]);
  expect(starts([at(0, 2), at(1, 1)])).toEqual([[1, 'Earlier']]);
  expect(starts([at(0, 1), at(1, 1)])).toEqual([]);
  expect(starts([at(0, 1, true)])).toEqual([[0, 'Pinned']]);
  expect(starts([at(0, 2, true), at(1, 1, true)], 'Pinned')).toEqual([[1, 'Earlier']]);
  expect(starts([])).toEqual([]);
});

it('says when, how long and how many in words', () => {
  const now = new Date(2026, 2, 8, 12).getTime();
  const ago = (minutes: number) => formatRelativeDate(now - minutes * 60_000, now);
  expect([0, 12, 130, 1500, 4400].map(ago)).toEqual(['Just now', '12m ago', '2h ago', 'Yesterday', '3d ago']);
  expect(ago(60 * 24 * 20)).toMatch(/Feb/);
  expect(subline(seedNote(0, { body: 'hello', updatedAt: now }), now)).toBe('Personal · edited just now · 1 word');
  expect(subline(seedNote(1, { body: '', updatedAt: now - 720_000 }), now)).toBe('Work · edited 12m ago · 0 words');
  expect(listSummary(7, 2, 'All', '')).toBe('7 notes, 2 pinned');
  expect(listSummary(7, 0, 'All', '')).toBe('7 notes');
  expect(listSummary(1, 2, 'Work', '')).toBe('1 note');
  expect(listSummary(1, 0, 'All', ' sam ')).toBe('1 note matches “sam”');
  expect(listSummary(0, 0, 'All', 'sam')).toBe('Nothing matches “sam”');
});

it('keeps the times true while the page stays open', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  m = await mountNotes([seedNote(0)]);
  const stamp = () => $(m!.host, '.notes-stamp')!.textContent;
  expect(stamp()).toBe('Just now');
  await advance(5 * 60_000);
  expect(stamp()).toBe('5m ago');
});

describe('Notes: loading', () => {
  it('shows the stored notes, pinned first then newest, with the first one open', async () => {
    m = await mountNotes(five());
    expect(rowTitles(m.host)).toEqual([
      'Note number 4', // pinned
      'Note number 0',
      'Note number 1',
      'Note number 2',
      'Note number 3',
    ]);
    // The first stored note (not the first row) is selected, and the row says so.
    expect(titleInput(m.host).value).toBe('Note number 0');
    expect(rows(m.host).filter((r) => r.getAttribute('aria-current') === 'true').map((r) => $(r, '.notes-title')!.textContent)).toEqual([
      'Note number 0',
    ]);
    expect(bodyArea(m.host).value).toContain('# Heading 0');
  });

  it('counts every place', async () => {
    m = await mountNotes(five());
    const counts = Object.fromEntries($$(m.host, '[data-place]').map((p) => [p.dataset['place'], $(p, '.px-row-count')!.textContent]));
    expect(counts).toEqual({ All: '5', Pinned: '1', Personal: '2', Work: '1', Ideas: '1', General: '1' });
    expect(place(m.host, 'Work').getAttribute('aria-label')).toBe('Work, 1');
    expect(m.host.textContent).toContain('5 notes, 1 pinned');
  });

  it('with nothing stored: the list says how to start, and there is no editor', async () => {
    m = await mountNotes([]);
    expect(rows(m.host)).toEqual([]);
    expect(m.host.textContent).toContain('No notes');
    expect(m.host.textContent).toContain('Ctrl+N starts a note');
    expect(titleInput(m.host)).toBeNull();
  });

  it('shows a spinner until the load lands', async () => {
    storage.doc = { notes: [seedNote(0)] };
    const { mountDuyoApp } = await import('@pyxis/app-sdk/duyo');
    const host = document.createElement('div');
    document.body.appendChild(host);
    let app!: ReturnType<typeof mountDuyoApp>;
    act(() => {
      app = mountDuyoApp('Notes.App', { element: host });
    });
    expect(app.root.$['list']!.get('loaded')).toBe(false);
    await act(async () => {});
    expect(app.root.$['list']!.get('loaded')).toBe(true);
    act(() => app.unmount());
    host.remove();
  });
});

describe('Notes: creating', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });

  it('opens a local blank General draft and does not persist it before writing', async () => {
    m = await mountNotes(five());
    click(button(m.host, 'New Note'));
    expect(rows(m.host).length).toBe(6);
    expect(titleInput(m.host).value).toBe('');
    expect(titleInput(m.host).placeholder).toBe('Add a title');
    expect(openRow(m.host)!.textContent).toContain('New note');
    await advance(499);
    expect(storage.saves).toHaveLength(0);
    await advance(1);
    expect(storage.saves).toHaveLength(0);
  });

  it('says "Saved" only once there is something stored', async () => {
    vi.useFakeTimers();
    const m = await mountNotes([]);
    const saved = () =>
      [...m.host.querySelectorAll<HTMLElement>('*')].some(
        (e) => e.childElementCount === 0 && e.textContent === 'Saved' && !e.closest('[style*="display: none"]')
      );
    await act(async () => { button(m.host, 'New Note').click(); });
    expect(saved()).toBe(false);
    const body = m.host.querySelector<HTMLTextAreaElement>('textarea')!;
    await act(async () => { fireEvent.input(body, { target: { value: 'milk' } }); });
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    expect(storage.saves).toHaveLength(1);
    expect(saved()).toBe(true);
    m.unmount();
    vi.useRealTimers();
  });

  it('keeps one blank draft and never overwrites an explicit title', async () => {
    m = await mountNotes(five());
    click(button(m.host, 'New Note'));
    click(button(m.host, 'New Note'));
    expect(rows(m.host)).toHaveLength(6);
    type(bodyArea(m.host), 'First line\nSecond line');
    expect(rowTitles(m.host)).toContain('First line');
    type(titleInput(m.host), 'My title');
    type(bodyArea(m.host), 'Edited line');
    expect(rowTitles(m.host)).toContain('My title');
    expect(titleInput(m.host).value).toBe('My title');
  });

  it('files the new note under the active category pill, and pins when viewing Pinned', async () => {
    m = await mountNotes(five());
    click(place(m.host, 'Work'));
    expect(place(m.host, 'Work').getAttribute('aria-current')).toBe('true');
    expect(place(m.host, 'All').getAttribute('aria-current')).toBe('false');
    click(button(m.host, 'New Note'));
    expect(m.app.root.$['editor']!.get('note')).toMatchObject({ category: 'Work', pinned: false });
    click(place(m.host, 'Pinned'));
    click(button(m.host, 'New Note'));
    expect(m.app.root.$['editor']!.get('note')).toMatchObject({ category: 'General', pinned: true });
    expect(rowTitles(m.host)).toContain('New note');
  });

  it('clears search when a new note would be hidden and scrolls it into view', async () => {
    const scrollSpy = vi.fn();
    Element.prototype.scrollIntoView = scrollSpy;
    m = await mountNotes(five());
    type(searchInput(m.host), 'nonexistent-filter');
    expect(rows(m.host)).toHaveLength(0);
    click(button(m.host, 'New Note'));
    await advance(0);
    expect(searchInput(m.host).value).toBe('');
    expect(rowTitles(m.host)).toContain('New note');
    expect(scrollSpy).toHaveBeenCalled();
  });
});

describe('Notes: editing and autosave', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });

  it('autosaves a title edit 500 ms after the last keystroke, as one save', async () => {
    m = await mountNotes(five());
    type(titleInput(m.host), 'Groceries');
    await advance(300);
    type(titleInput(m.host), 'Groceries list');
    await advance(499);
    expect(storage.saves).toHaveLength(0);
    expect(m.host.textContent).toContain('Saving…');
    await advance(1);
    expect(storage.saves).toHaveLength(1);
    expect(storage.saves[0]!.notes.find((n) => n.id === 'n0')!.title).toBe('Groceries list');
    expect(m.host.textContent).toContain('Saved');
    // The list row follows the field at once.
    expect(rowTitles(m.host)).toContain('Groceries list');
  });

  it('autosaves a body edit, updates the stats and preview, and moves the note to the top', async () => {
    m = await mountNotes(five());
    type(bodyArea(m.host), 'one two three');
    expect(bodyArea(m.host).value).toBe('one two three');
    expect(m.host.textContent).toContain(' · 3 words');
    expect(rowTitles(m.host)[1]).toBe('Note number 0'); // pinned n4 stays first; n0 newest after it
    expect(openRow(m.host)!.textContent).toContain('one two three');
    await advance(500);
    expect(storage.saves.at(-1)!.notes.find((n) => n.id === 'n0')!.body).toBe('one two three');
  });

  it('says "1 word" for one, and counts an empty body as 0 words', async () => {
    m = await mountNotes(five());
    type(bodyArea(m.host), 'hello');
    expect(m.host.textContent).toContain(' · 1 word');
    type(bodyArea(m.host), '');
    expect(m.host.textContent).toContain(' · 0 words');
  });

  it('changes the category from the dropdown', async () => {
    m = await mountNotes(five());
    const dropdown = m.app.root.$['editor']!.$['category']!;
    act(() => {
      dropdown.set('value', 'Ideas');
      dropdown.doChange({ value: 'Ideas' });
    });
    await advance(500);
    expect(storage.saves.at(-1)!.notes.find((n) => n.id === 'n0')!.category).toBe('Ideas');
    expect(m.app.root.$['editor']!.get('note')).toMatchObject({ category: 'Ideas' });
  });

  it('saves what is pending when the app goes away, and on beforeunload', async () => {
    m = await mountNotes(five());
    type(titleInput(m.host), 'About to close');
    expect(storage.saves).toHaveLength(0);
    act(() => {
      window.dispatchEvent(new Event('beforeunload'));
    });
    expect(storage.saves).toHaveLength(1);
    expect(storage.saves[0]!.notes.find((n) => n.id === 'n0')!.title).toBe('About to close');

    type(titleInput(m.host), 'And again');
    m.unmount();
    m = undefined;
    expect(storage.saves).toHaveLength(2);
    expect(storage.saves[1]!.notes.find((n) => n.id === 'n0')!.title).toBe('And again');
    // The pending timer died with it: no third save.
    await advance(1000);
    expect(storage.saves).toHaveLength(2);
  });
});

describe('Notes: pin', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });

  it('pins the open note: it jumps ahead, Pinned counts it, and it is saved', async () => {
    m = await mountNotes(five());
    const flip = () => act(() => void fireEvent.keyDown($(m!.host, '[role="switch"]')!, { key: ' ' }));
    flip();
    expect(m.app.root.$['editor']!.get('note')).toMatchObject({ pinned: true });
    expect(rowTitles(m.host).slice(0, 2).sort()).toEqual(['Note number 0', 'Note number 4']);
    expect(count(m.host, 'Pinned')).toBe('2');
    await advance(500);
    expect(storage.saves.at(-1)!.notes.filter((n) => n.pinned).map((n) => n.id).sort()).toEqual(['n0', 'n4']);

    flip();
    expect(count(m.host, 'Pinned')).toBe('1');
  });
});

describe('Notes: filtering', () => {
  it('filters by category pill and by Pinned', async () => {
    m = await mountNotes(five());
    click(place(m.host, 'Personal'));
    expect(rowTitles(m.host).sort()).toEqual(['Note number 0', 'Note number 4']);
    expect(m.host.textContent).toContain('2 notes');
    click(place(m.host, 'Pinned'));
    expect(rowTitles(m.host)).toEqual(['Note number 4']);
    click(place(m.host, 'Ideas'));
    expect(rowTitles(m.host)).toEqual(['Note number 2']);
    click(place(m.host, 'All'));
    expect(rows(m.host)).toHaveLength(5);
  });

  it('searches titles and bodies, case-insensitively, within the category', async () => {
    const notes = five();
    notes[2]!.body = 'The quick Brown fox';
    m = await mountNotes(notes);
    type(searchInput(m.host), 'number 3');
    expect(rowTitles(m.host)).toEqual(['Note number 3']);
    type(searchInput(m.host), 'BROWN');
    expect(rowTitles(m.host)).toEqual(['Note number 2']);
    type(searchInput(m.host), '  ');
    expect(rows(m.host)).toHaveLength(5);

    click(place(m.host, 'Work'));
    type(searchInput(m.host), 'brown');
    expect(rows(m.host)).toHaveLength(0); // n2 is Ideas
    expect(m.host.textContent).toContain('Nothing matches “brown”');
    type(searchInput(m.host), '');
    expect(rowTitles(m.host)).toEqual(['Note number 1']);
  });
});

describe('Notes: opening and deleting', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });

  it('clicking a row opens that note', async () => {
    m = await mountNotes(five());
    click(rows(m.host).find((r) => r.textContent!.includes('Note number 3'))!);
    expect(titleInput(m.host).value).toBe('Note number 3');
    expect(openRow(m.host)!.textContent).toContain('Note number 3');
  });

  it('asks via warning Dialog, can be cancelled, and deletes on Confirm, opening the next one down', async () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => {});
    m = await mountNotes(five());
    await menu(m.host, 'Delete Note…', () => advance(0));
    expect(document.body.textContent).toContain('Delete “Note number 0”?');
    const dialog = document.body.querySelector('.mochi-dialog-overlay.open [role="dialog"]');
    expect(dialog?.getAttribute('data-tone')).toBe('warning');
    click($$(document.body, 'button').filter((b) => b.textContent === '(Cancel)').at(-1)!);
    expect(close).not.toHaveBeenCalled();
    expect(rows(m.host)).toHaveLength(5);

    await menu(m.host, 'Delete Note…', () => advance(0));
    click($$(document.body, 'button').filter((b) => b.textContent === '(Delete Note)').at(-1)!);
    expect(rowTitles(m.host)).not.toContain('Note number 0');
    expect(rows(m.host)).toHaveLength(4);
    expect(m.app.root.$['stack']!.get('activeIndex')).toBe(2);
    expect(titleInput(m.host).value).toBe('Note number 1');
    await advance(500);
    expect(storage.saves.at(-1)!.notes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3', 'n4']);
  });

  it('one pane at a time: a place shows its list, with the open note waiting at the edge', async () => {
    stubWidth(390);
    m = await mountNotes(five());
    const stack = m.app.root.$['stack']!;
    expect(stack.get('activeIndex')).toBe(2);
    click(place(m.host, 'Work'));
    expect([stack.get('activeIndex'), stack.get('upcoming')]).toEqual([1, 'editorPanel']);
    click($(m.host, 'button[aria-label="Open Note number 0"]')!);
    expect([stack.get('activeIndex'), stack.get('upcoming')]).toEqual([2, '']);
    click($(m.host, 'button[aria-label="Back to Work"]')!);
    expect([stack.get('activeIndex'), stack.get('upcoming')]).toEqual([1, 'editorPanel']);
  });

  it('deleting the last note leaves the list in front', async () => {
    m = await mountNotes([seedNote(0)]);
    await menu(m.host, 'Delete Note…', () => advance(0));
    click(button(document.body, 'Delete Note'));
    expect(m.app.root.$['stack']!.get('activeIndex')).toBe(1);
    expect(m.host.textContent).toContain('No notes yet');
  });
});

describe('Notes: copy and export', () => {
  it('copies "title, blank line, body" and shows Copied for two seconds only after resolution', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    m = await mountNotes([seedNote(0, { title: 'T', body: 'B' })]);
    await menu(m.host, 'Copy', () => advance(0));
    expect(writeText).toHaveBeenCalledWith('T\n\nB');
    await act(async () => {});
    expect($(m.host, '.px-save')!.textContent).toBe('Copied');
    await advance(2000);
    expect($(m.host, '.px-save')!.textContent).toBe('Saved');
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('says so on clipboard rejection and does not flash Copied', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const writeText = vi.fn(async () => {
      throw new Error('denied');
    });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    m = await mountNotes([seedNote(0, { title: 'T', body: 'B' })]);
    await menu(m.host, 'Copy', () => advance(0));
    await act(async () => {});
    expect($(m.host, '.px-save')!.textContent).toBe('Could not copy');
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('exports the note as markdown named after its title', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob | MediaSource) => {
      blobs.push(b as Blob);
      return 'blob:x';
    });
    URL.revokeObjectURL = vi.fn();
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    });
    m = await mountNotes([seedNote(0, { title: 'My: Note!', body: 'text' })]);
    await menu(m.host, 'Export as Markdown', () => advance(0));
    expect(downloads).toEqual(['my__note_.md']);
    expect(await blobs[0]!.text()).toBe('# My: Note!\n\ntext');
  });
});

describe('Notes: Wave B regression, save failure, accessibility & shortcuts', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });

  it('snippetOf preserves digits and uppercase letters (regression for "Hello World\\n123 Test")', () => {
    expect(snippetOf('Hello World\n123 Test')).toBe('Hello World\n123 Test');
    expect(snippetOf('# Heading\n--- 42 Items')).toBe('Heading\n42 Items');
  });

  it('shows role=alert save error banner with Retry when saveAppData returns false, and recovers on retry', async () => {
    m = await mountNotes(five());
    storage.saveResult = false;
    type(titleInput(m.host), 'Unsaved');
    await advance(500);
    await act(async () => {});
    expect(m.app.root.get('saveStatus')).toBe('error');
    // One line, on the pane in front.
    expect($$(m.host, '[role="alert"]')).toHaveLength(1);
    const alert = $(m.host, '.notes-editor [role="alert"]');
    expect(alert?.textContent).toContain('Not saved');

    storage.saveResult = true;
    const retryBtn = $$(alert!, 'button').find((b) => b.textContent?.includes('Retry'))!;
    click(retryBtn);
    await act(async () => {});
    expect(m.app.root.get('saveStatus')).toBe('saved');
    expect(m.host.textContent).toContain('Saved');
  });

  it('flushes pending edits on pagehide', async () => {
    m = await mountNotes(five());
    type(titleInput(m.host), 'Pagehide edit');
    expect(storage.saves).toHaveLength(0);
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(storage.saves).toHaveLength(1);
    expect(storage.saves[0]!.notes.find((n) => n.id === 'n0')!.title).toBe('Pagehide edit');
  });

  it('search clear button, keyboard accessible NoteRow, aria-labels, and Ctrl+N/Ctrl+F/Escape', async () => {
    m = await mountNotes(five());
    // Keyboard focusable NoteRow (tabIndex=0 + Enter/Space)
    const targetRow = rows(m.host).find((r) => r.textContent!.includes('Note number 3'))!;
    expect(targetRow.getAttribute('tabindex')).toBe('0');
    act(() => {
      fireEvent.keyDown(targetRow, { key: 'Enter' });
    });
    expect(titleInput(m.host).value).toBe('Note number 3');
    const row2 = rows(m.host).find((r) => r.textContent!.includes('Note number 2'))!;
    act(() => {
      fireEvent.keyDown(row2, { key: ' ' });
    });
    expect(titleInput(m.host).value).toBe('Note number 2');

    // Ctrl+F focuses search, clear button clears it
    act(() => {
      fireEvent.keyDown(document, { key: 'f', ctrlKey: true });
    });
    expect(document.activeElement).toBe(searchInput(m.host));
    type(searchInput(m.host), 'number 1');
    expect(rowTitles(m.host)).toEqual(['Note number 1']);
    click($(m.host, 'button[aria-label="Clear Search"]')!);
    expect(searchInput(m.host).value).toBe('');
    expect(rows(m.host)).toHaveLength(5);

    // Escape clears search
    type(searchInput(m.host), 'number 1');
    expect(rows(m.host)).toHaveLength(1);
    act(() => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });
    expect(searchInput(m.host).value).toBe('');
    expect(rows(m.host)).toHaveLength(5);

    // Ctrl+N creates a new note
    act(() => {
      fireEvent.keyDown(document, { key: 'n', ctrlKey: true });
    });
    expect(rows(m.host)).toHaveLength(6);
    expect(titleInput(m.host).value).toBe('');
    expect(titleInput(m.host).placeholder).toBe('Add a title');
    await advance(0);
    expect(document.activeElement).toBe(bodyArea(m.host));
    type(bodyArea(m.host), 'A provisional title\nMore detail');
    expect(rowTitles(m.host)).toContain('A provisional title');
    act(() => window.dispatchEvent(new Event('pagehide')));
    expect(storage.saves.at(-1)!.notes.some((n) => n.body === 'A provisional title\nMore detail' && n.title === '')).toBe(true);
  });
});
