
import { loadAppData, saveAppData, t, tn } from '@pyxis/app-sdk';
import type { Component } from '@duyojs/duyo';
import { nameWindow, onDestroy, view } from '@pyxis/app-sdk/duyo';
import { columnWidth, isNarrow, placePane, type Place, type SaveState } from '@pyxis/app-sdk/duyo/panes';
import spec from './NotesApp.view.json';
import {
  AUTOSAVE_MS,
  CATEGORIES,
  PLACES,
  STORE,
  categoryCounts,
  categoryName,
  displayTitle,
  filterNotes,
  listSummary,
  newNote,
  subline,
  type Note,
  type NotesDoc,
} from './model';
import type { CodeBehind } from './NotesApp.view.gen';
import './NotesList';
import './NoteEditor';
import './notes.css';

/** The stack's panes, in order (places is 0). The editor is there while a note is open. */
const LIST = 1;
const EDITOR = 2;

function hasOpenModalOrPopup(): boolean {
  return Boolean(
    document.querySelector(
      '.mochi-dialog-overlay.open, [role="dialog"][aria-modal="true"]:not(.mochi-dialog):not([aria-hidden="true"]), .mochi-dropdown-trigger[aria-expanded="true"]'
    )
  );
}

/**
 * Notes on Remochi's time line: places, the notes in one, the open note in front.
 *
 * This kind owns the data (the notes, the selection, the filters) and the persistence; the
 * panes are views of it. A change goes: handler -> `mutate` (new array, autosave
 * scheduled) -> `sync` (push what the panes show). Nothing else writes to the panes.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.setAttributes({ 'data-window-id': this.windowId });
    this._saveTimer = null as ReturnType<typeof setTimeout> | null;
    this._saveSeq = 0;
    this._dirty = false;
    this._draftIds = new Set<string>();
    this._countsKey = '';

    const fitColumns = () => this.$.stack.setPeek(columnWidth(window.innerWidth));
    fitColumns();

    // Save what is pending when the page goes (a closing window) or the app is destroyed.
    const flush = () => {
      if (this._saveTimer) {
        clearTimeout(this._saveTimer);
        this._saveTimer = null;
      }
      if (!this._dirty) return;
      this._dirty = false;
      const seq = ++(this._saveSeq as number);
      void this.persist(seq);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!this.destroyed) this.handleKeyDown(e);
    };
    window.addEventListener('beforeunload', flush);
    window.addEventListener('pagehide', flush);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', fitColumns);
    onDestroy(this, () => {
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', fitColumns);
      flush();
    });

    void loadAppData<NotesDoc>(STORE, { notes: [] }).then((doc) => {
      if (this.destroyed) return;
      const first = doc.notes[0];
      this.setNotes(doc.notes);
      this.setLoaded(true);
      this.open(first?.id ?? null);
    });
    this.sync();
  },

  handleKeyDown(e: KeyboardEvent) {
    const target = e.target as HTMLElement | null;
    if (
      this.$.deleteDialog.getOpen() ||
      this.$.editor.$['menu']?.get('open') ||
      hasOpenModalOrPopup() ||
      target?.closest?.('.mochi-dialog-overlay, .mochi-contextual-popup')
    ) {
      return;
    }

    const key = e.key;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && key.toLowerCase() === 'n') {
      e.preventDefault();
      this.addNote();
      return;
    }
    if (mod && !e.altKey && key.toLowerCase() === 'f') {
      e.preventDefault();
      if (isNarrow(this.$.stack)) this.showList();
      this.$.list.focusSearch();
      return;
    }
    if (!mod && !e.altKey && key === 'Escape' && this.search !== '') {
      e.preventDefault();
      this.setSearch('');
      this.sync();
    }
  },

  // Handlers for the panes' events.
  addNote() {
    if (!this.loaded) return true;
    // Replace only untouched, in-memory drafts. A user-cleared saved note stays.
    const existing = (this.notes as Note[]).filter(n => !this._draftIds.has(n.id));
    this._draftIds.clear();
    const note = newNote(this.category);
    this._draftIds.add(note.id);
    const q = (this.search as string).trim().toLowerCase();
    if (q && !note.title.toLowerCase().includes(q) && !note.body.toLowerCase().includes(q)) {
      this.setSearch('');
    }
    // Keep a new draft local until the writer makes a meaningful edit.
    this.setNotes([note, ...existing]);
    this.sync();
    this.select(note.id);
    this.$.list.scrollToId(note.id);
    // New notes are for writing: land the caret in the body as soon as the editor
    // panel has been rendered, without making the title field a required first step.
    setTimeout(() => {
      if (this.destroyed || this.selectedId !== note.id) return;
      const host = document.querySelector(`[data-duyo-id="${this.$.editor.id}"]`);
      host?.querySelector<HTMLTextAreaElement>('textarea')?.focus({ preventScroll: true });
    }, 0);
    return true;
  },
  selectNote(_sender, event) {
    this.select(event['id']);
    return true;
  },
  /** The stack moved. Behind the list, the open note waits at the right edge. */
  panelMoved(_sender, event) {
    if ((event['index'] as number) < EDITOR) this.showList(event['index'] as number);
    this.pushSaveStatus();
    return true;
  },
  comeForward() {
    placePane(this.$.stack, this.$.editorPanel, EDITOR, 'front');
    this.pushSaveStatus();
    return true;
  },
  showList(index = LIST) {
    placePane(this.$.stack, this.$.editorPanel, EDITOR, this.selected() ? 'waiting' : 'gone');
    this.$.stack.setActiveIndex(index);
  },
  pickPlace(sender: Component) {
    this.setCategory((sender['item'] as Place).id);
    // The open note stays beside the list; one pane at a time shows what was picked.
    if (!this.selected() || isNarrow(this.$.stack)) this.showList();
    this.sync();
    return true;
  },
  setupPlace(_sender, event) {
    event['component'].setCurrent(event['item'].id === this.category);
    return true;
  },
  askDelete() {
    const note = this.selected() as Note | null;
    if (!note) return true;
    this.$.deleteDialog.setTitle(t('Delete “{name}”?', { name: displayTitle(note).slice(0, 60) }));
    this.$.deleteDialog.setOpen(true);
    return true;
  },
  deleteConfirmed() {
    const note = this.selected() as Note | null;
    if (!note) return true;
    // The next note down takes its place, as in any list; one pane at a time goes back to the list.
    const shown = filterNotes(this.notes, this.search, this.category);
    const at = shown.findIndex((n) => n.id === note.id);
    const next = isNarrow(this.$.stack) ? null : (shown[at + 1] ?? shown[at - 1] ?? null);
    this.mutate((prev: Note[]) => prev.filter((n) => n.id !== note.id));
    this.open(next?.id ?? null);
    return true;
  },
  editNote(_sender, event) {
    const id = this.selectedId as string | null;
    if (id === null) return true;
    const patch = event['patch'] as Partial<Note>;
    if (patch.title?.trim() || patch.body?.trim()) this._draftIds.delete(id);
    this.mutate((prev: Note[]) => prev.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n)));
    this.sync();
    return true;
  },
  searchEdited(_sender, event) {
    this.setSearch(String(event['value'] ?? ''));
    this.sync();
    return true;
  },
  retrySave() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    const seq = ++(this._saveSeq as number);
    this._dirty = true;
    this.setSaveStatus('saving');
    void this.persist(seq);
    return true;
  },

  selected() {
    return (this.notes as Note[]).find((n) => n.id === this.selectedId) ?? null;
  },

  /** Puts a note in front, or nothing: then the list is. */
  open(id: string | null) {
    this.setSelectedId(id);
    placePane(this.$.stack, this.$.editorPanel, EDITOR, id === null ? 'gone' : 'front');
    this.sync();
  },

  /** Selecting brings the note forward. */
  select(id: string) {
    const previous = this.selectedId;
    if (id !== previous && this._draftIds.delete(previous)) {
      this.setNotes((this.notes as Note[]).filter(n => n.id !== previous));
    }
    this.open(id);
  },

  async persist(seq: number) {
    let ok = false;
    try {
      const notes = (this.notes as Note[]).filter((note) => !(this._draftIds as Set<string>).has(note.id));
      ok = await saveAppData(STORE, { notes } satisfies NotesDoc);
    } catch {
      ok = false;
    }
    if (this.destroyed || seq !== this._saveSeq) return;
    this._dirty = !ok;
    this.setSaveStatus(ok ? 'saved' : 'error');
  },

  /** Replaces the notes (never edits in place: rows compare items by identity) and schedules the save. */
  mutate(change: (prev: Note[]) => Note[]) {
    const next = change(this.notes as Note[]);
    this.setNotes(next);
    const seq = ++(this._saveSeq as number);
    this._dirty = true;
    this.setSaveStatus('saving');
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      void this.persist(seq);
    }, AUTOSAVE_MS);
  },

  /** An untouched draft is not stored, so it must not read "Saved". One pane says a save failed. */
  pushSaveStatus() {
    const { list, editor, stack } = this.$;
    const draft = (this._draftIds as Set<string>).has(this.selectedId);
    const failed = this.saveStatus === 'error';
    const editing = stack.getActiveIndex() === EDITOR;
    editor.setSaveState((failed ? (editing ? 'error' : 'unsaved') : draft ? 'unsaved' : this.saveStatus) as SaveState);
    list.setFailed(failed && !editing);
  },

  /** Pushes what the panes show. Setting a value a pane already has changes nothing. */
  sync() {
    this.pushSaveStatus();
    const $ = this.$;
    const notes = this.notes as Note[];
    const items = filterNotes(notes, this.search, this.category);

    // Counts are rebuilt from every note on each call; only push them when one moved.
    const counts = categoryCounts(notes);
    const countsKey = JSON.stringify(counts);
    if (countsKey !== this._countsKey) {
      this._countsKey = countsKey;
      const place = (id: string): Place => ({ id, label: categoryName(id), count: counts[id] ?? 0 });
      $.places.setItems(PLACES.map(place));
      $.categories.setItems(CATEGORIES.map(place));
      $.total.setContent(notes.length ? tn(notes.length, { one: '{count} note', other: '{count} notes' }) : t('Nothing stored yet'));
    }
    if (this._placed !== this.category) {
      this._placed = this.category;
      $.places.refresh();
      $.categories.refresh();
      $.listHeader.setContent(categoryName(this.category));
    }
    $.listSub.setContent(this.loaded ? listSummary(items.length, counts['Pinned'] ?? 0, this.category, this.search) : '');
    $.list.setCategory(this.category);
    $.list.setSearch(this.search);
    $.list.setSelectedId(this.selectedId);
    $.list.setLoaded(this.loaded);
    $.list.setItems(items);

    const open = this.selected() as Note | null;
    $.editor.setNote(open);
    if (open) {
      $.noteHeader.setContent(displayTitle(open));
      $.noteSub.setContent(subline(open));
    }
    nameWindow(open && displayTitle(open));
  },

  saveStatusChanged() {
    this.pushSaveStatus();
  },
} satisfies CodeBehind);
