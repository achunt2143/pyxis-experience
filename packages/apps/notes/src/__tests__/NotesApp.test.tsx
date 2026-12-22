// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { snippetOf, type Note } from '../model';
import {
  $,
  $$,
  bodyArea,
  click,
  mountNotes,
  pill,
  rowTitles,
  rows,
  searchInput,
  seedNote,
  storage,
  stubCanvas,
  titled,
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

it('shows Earlier exactly at the first older unpinned result and removes it on filtering', async () => {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  m = await mountNotes([
    seedNote(1, { updatedAt: yesterday.getTime(), title: 'Archive', pinned: false }),
    seedNote(2, { updatedAt: Date.now(), title: 'Current', pinned: false }),
    seedNote(3, { updatedAt: yesterday.getTime(), title: 'Favourite', pinned: true }),
  ]);
  const dividers = () => $$(m!.host, '.remochi-word-divider');
  expect(dividers()).toHaveLength(1);
  expect(dividers()[0]!.textContent).toBe('Earlier');
  expect(dividers()[0]!.nextElementSibling?.textContent).toContain('Archive');
  click(rows(m.host)[0]!);
  expect(titleInput(m.host).value).toBe('Favourite');
  click(dividers()[0]!);
  expect(titleInput(m.host).value).toBe('Favourite');
  type(searchInput(m.host), 'Archive');
  expect(dividers()).toHaveLength(0);
  type(searchInput(m.host), '');
  expect(dividers()).toHaveLength(1);
});

it('retires the date break and updates times while the page stays open overnight', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date(2026, 2, 8, 23, 59, 59));
  m = await mountNotes([
    seedNote(1, { updatedAt: Date.now() }),
    seedNote(2, { updatedAt: new Date(2026, 2, 7).getTime() }),
  ]);
  const stamp = () => $(m!.host, '.notes-stamp')!.textContent;
  const before = stamp();
  expect($$(m.host, '.remochi-word-divider')).toHaveLength(1);
  await advance(1000);
  expect($$(m.host, '.remochi-word-divider')).toHaveLength(0);
  expect(stamp()).not.toEqual(before);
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
    expect(rows(m.host).filter((r) => r.getAttribute('aria-pressed') === 'true').map((r) => $(r, '.notes-title')!.textContent)).toEqual([
      'Note number 0',
    ]);
    expect(bodyArea(m.host).value).toContain('# Heading 0');
    expect($(m.host, '[title="Pin"]')).toBeTruthy();
  });

  it('draws every icon it names (pyxis.Icon warns once for a name lucide lacks, and draws nothing)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    m = await mountNotes(five());
    expect(warn.mock.calls.filter(([text]) => String(text).startsWith('pyxis.Icon'))).toEqual([]);
    expect($(m.host, 'svg[data-duyo-kind="pyxis.Icon"]')).toBeTruthy();
    expect($(m.host, '.mochi-button svg')).toBeNull();
  });

  it('reveals category counts from the list filter', async () => {
    m = await mountNotes(five());
    const filter = $(m.host, '.notes-filters button')!;
    const pills = m.app.root.$['list']!.$['pills']!;
    expect(pills.get('showing')).toBe(false);
    click(filter);
    expect(pills.get('showing')).toBe(true);
    const counts = Object.fromEntries(
      $$(m.host, '.notes-pill').map((p) => [p.children[p.children.length - 2]!.textContent, p.lastElementChild!.textContent])
    );
    expect(counts).toEqual({ All: '5', Pinned: '1', Personal: '2', Work: '1', Ideas: '1', General: '1' });
    expect(m.host.textContent).toContain('All Notes');
  });

  it('with nothing stored: an empty list and the editor placeholder', async () => {
    m = await mountNotes([]);
    expect(rows(m.host)).toEqual([]);
    expect(m.host.textContent).toContain('No notes');
    expect(m.host.textContent).toContain('No note selected');
    expect(titleInput(m.host).closest('[style*="display: none"]')).toBeTruthy();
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
    click(titled(m.host, 'New note'));
    expect(rows(m.host).length).toBe(6);
    expect(titleInput(m.host).value).toBe('');
    expect(titleInput(m.host).placeholder).toBe('Add a title');
    expect(rows(m.host).find((r) => r.getAttribute('aria-pressed') === 'true')!.textContent).toContain('New note');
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
    await act(async () => { m.host.querySelector<HTMLElement>('[aria-label="New note"]')!.click(); });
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
    click(titled(m.host, 'New note'));
    click(titled(m.host, 'New note'));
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
    click(pill(m.host, 'Work'));
    expect(pill(m.host, 'Work').getAttribute('aria-pressed')).toBe('true');
    expect(pill(m.host, 'All').getAttribute('aria-pressed')).toBe('false');
    click(titled(m.host, 'New note'));
    expect(m.app.root.$['editor']!.get('note')).toMatchObject({ category: 'Work', pinned: false });
    click(pill(m.host, 'Pinned'));
    click(titled(m.host, 'New note'));
    expect(m.app.root.$['editor']!.get('note')).toMatchObject({ category: 'General', pinned: true });
    expect(rowTitles(m.host)).toContain('New note');
  });

  it('clears search when a new note would be hidden and scrolls it into view', async () => {
    const scrollSpy = vi.fn();
    Element.prototype.scrollIntoView = scrollSpy;
    m = await mountNotes(five());
    type(searchInput(m.host), 'nonexistent-filter');
    expect(rows(m.host)).toHaveLength(0);
    click(titled(m.host, 'New note'));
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
    expect(m.host.textContent).toContain('3 words · 13 characters');
    expect(rowTitles(m.host)[1]).toBe('Note number 0'); // pinned n4 stays first; n0 newest after it
    expect(rows(m.host).find((r) => r.getAttribute('aria-pressed') === 'true')!.textContent).toContain('one two three');
    await advance(500);
    expect(storage.saves.at(-1)!.notes.find((n) => n.id === 'n0')!.body).toBe('one two three');
  });

  it('says "1 word" for one, and counts an empty body as 0 words', async () => {
    m = await mountNotes(five());
    type(bodyArea(m.host), 'hello');
    expect(m.host.textContent).toContain('1 word · 5 characters');
    type(bodyArea(m.host), '');
    expect(m.host.textContent).toContain('0 words · 0 characters');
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

  it('pins the open note: it jumps ahead, the pill counts it, and it is saved', async () => {
    m = await mountNotes(five());
    click(titled(m.host, 'Pin'));
    expect($(m.host, '[title="Unpin"]')).toBeTruthy();
    expect(rowTitles(m.host).slice(0, 2).sort()).toEqual(['Note number 0', 'Note number 4']);
    expect(pill(m.host, 'Pinned').lastElementChild!.textContent).toBe('2');
    await advance(500);
    expect(storage.saves.at(-1)!.notes.filter((n) => n.pinned).map((n) => n.id).sort()).toEqual(['n0', 'n4']);

    click(titled(m.host, 'Unpin'));
    expect(pill(m.host, 'Pinned').lastElementChild!.textContent).toBe('1');
  });
});

describe('Notes: filtering', () => {
  it('filters by category pill and by Pinned', async () => {
    m = await mountNotes(five());
    click(pill(m.host, 'Personal'));
    expect(rowTitles(m.host).sort()).toEqual(['Note number 0', 'Note number 4']);
    expect(m.host.textContent).toContain('Personal Notes');
    click(pill(m.host, 'Pinned'));
    expect(rowTitles(m.host)).toEqual(['Note number 4']);
    click(pill(m.host, 'Ideas'));
    expect(rowTitles(m.host)).toEqual(['Note number 2']);
    click(pill(m.host, 'All'));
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

    click(pill(m.host, 'Work'));
    type(searchInput(m.host), 'brown');
    expect(rows(m.host)).toHaveLength(0); // n2 is Ideas
    expect(m.host.textContent).toContain('No matches');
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
    expect(rows(m.host).find((r) => r.getAttribute('aria-pressed') === 'true')!.textContent).toContain('Note number 3');
  });

  it('asks via warning Dialog, can be cancelled, and deletes on Confirm returning stack to 0', async () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => {});
    m = await mountNotes(five());
    click(titled(m.host, 'Delete'));
    expect(document.body.textContent).toContain(' will be deleted for good.');
    const dialog = document.body.querySelector('.mochi-dialog-overlay.open [role="dialog"]');
    expect(dialog?.getAttribute('data-tone')).toBe('warning');
    click($$(document.body, 'button').filter((b) => b.textContent === '(Cancel)').at(-1)!);
    expect(close).not.toHaveBeenCalled();
    expect(rows(m.host)).toHaveLength(5);

    click(titled(m.host, 'Delete'));
    click($$(document.body, 'button').filter((b) => b.textContent === '(Delete)').at(-1)!);
    expect(rowTitles(m.host)).not.toContain('Note number 0');
    expect(rows(m.host)).toHaveLength(4);
    expect(m.app.root.$['stack']!.get('activeIndex')).toBe(0);
    expect(m.host.textContent).toContain('No note selected');
    expect(titleInput(m.host).closest('[style*="display: none"]')).toBeTruthy();
    await advance(500);
    expect(storage.saves.at(-1)!.notes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3', 'n4']);
  });

  it('Back button returns stack activeIndex to 0', async () => {
    m = await mountNotes(five());
    expect(m.app.root.$['stack']!.get('activeIndex')).toBe(1);
    const backBtn = $(m.host, 'button[aria-label="Back to Notes"]')!;
    expect(backBtn).toBeTruthy();
    click(backBtn);
    expect(m.app.root.$['stack']!.get('activeIndex')).toBe(0);
  });
});

describe('Notes: copy and export', () => {
  it('copies "title, blank line, body" and shows Copied for two seconds only after resolution', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    m = await mountNotes([seedNote(0, { title: 'T', body: 'B' })]);
    click(titled(m.host, 'Copy'));
    expect(writeText).toHaveBeenCalledWith('T\n\nB');
    await act(async () => {});
    expect(m.app.root.$['editor']!.$['copyButton']!.get('content')).toBe('Copied');
    await advance(2000);
    expect(m.app.root.$['editor']!.$['copyButton']!.get('content')).toBe('Copy');
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('shows inline error on clipboard rejection and does not flash Copied', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const writeText = vi.fn(async () => {
      throw new Error('denied');
    });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    m = await mountNotes([seedNote(0, { title: 'T', body: 'B' })]);
    click(titled(m.host, 'Copy'));
    await act(async () => {});
    expect(m.app.root.$['editor']!.$['copyButton']!.get('content')).toBe('Copy');
    expect($(m.host, '[role="alert"]')!.textContent).toContain('Could not copy');
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('exports the note as markdown named after its title', async () => {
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
    click(titled(m.host, 'Export as Markdown'));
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
    const alert = $$(m.host, '[role="alert"]').find((el) => el.style.display !== 'none');
    expect(alert?.textContent).toContain('Could not save');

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
    // aria-labels on icon buttons
    for (const label of ['Pin', 'Copy', 'Export as Markdown', 'Delete', 'Back to Notes']) {
      expect($(m.host, `button[aria-label="${label}"]`), label).toBeTruthy();
    }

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
