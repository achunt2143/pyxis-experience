import { t } from '@pyxis/app-sdk';
import { type Component } from '@duyojs/duyo';
import { onDestroy, view } from '@pyxis/app-sdk/duyo';
import spec from './NotesList.view.json';
import { groupStarts, type Note } from './model';
import type { CodeBehind } from './NotesList.view.gen';
import './NoteRow';

/**
 * The list pane under its Header: search, the notes, New Note. It holds no state of its
 * own: the app pushes everything in, and the pane raises what the user did.
 */
export default view(spec, {
  create() {
    this.inherited();
    this._scrollTimer = null as ReturnType<typeof setTimeout> | null;
    this._starts = new Map<number, string>();
    // "12m ago" goes stale while the page stays open, and at midnight today's notes are earlier.
    let day = new Date().toDateString();
    const clock = setInterval(() => {
      if (this.destroyed) return;
      this.$.rows.rows().forEach((row: Component) => row['updateDate']());
      const now = new Date().toDateString();
      if (now === day) return;
      day = now;
      this.itemsChanged();
    }, 60_000);
    onDestroy(this, () => {
      clearInterval(clock);
      if (this._scrollTimer) clearTimeout(this._scrollTimer);
    });
    this.$.searchBar.setPrompt(t('Search notes…'));
    this.itemsChanged();
    this.loadedChanged();
  },

  focusSearch() {
    this.$.searchBar.focusField();
  },

  scrollToId(id: string) {
    if (this._scrollTimer) clearTimeout(this._scrollTimer);
    this._scrollTimer = setTimeout(() => {
      this._scrollTimer = null;
      if (this.destroyed) return;
      const row = this.$.rows.rowFor(id);
      if (!row) return;
      document.querySelector(`[data-duyo-id="${row.id}"]`)?.scrollIntoView?.({ block: 'nearest' });
    }, 0);
  },

  // Events from inside the pane, re-raised as the pane's own (the app handles those).
  add() {
    this.doAddNote();
    return true;
  },
  retry() {
    this.doRetrySave();
    return true;
  },
  searchInput(_sender, event) {
    this.doSearchChange({ value: event['value'] });
    return true;
  },
  pickNote(sender: Component) {
    this.doSelectNote({ id: (sender['item'] as Note).id });
    return true;
  },
  /** Raised for every row on every refresh: per-row state that is not the item. */
  setupRow(_sender, event) {
    const row = event['component'];
    row.place(this._starts.get(event['index']) ?? '', this.category === 'All' || this.category === 'Pinned');
    row.setSelected(event['item'].id === this.selectedId);
    return true;
  },

  // Published properties pushed in by the app.
  itemsChanged() {
    const items = this.items as Note[];
    this._starts = groupStarts(items, this.category);
    this.$.rows.setItems(items);
    this.$.rows.refresh();
    this.sayEmpty();
  },
  /** What an empty list says: how to fill it, or how to find something. */
  sayEmpty() {
    const empty = this.loaded && (this.items as Note[]).length === 0;
    this.$.empty.setShowing(empty);
    if (!empty) return;
    const searching = String(this.search ?? '').trim() !== '';
    this.$.emptyText.setContent(
      searching
        ? t('Search looks in titles and text, in this category only.')
        : t('Notes save to Pyxis storage as you type, so there is nothing to keep track of.')
    );
    this.$.emptyHint.setContent(searching ? t('Escape clears the search.') : t('Ctrl+N starts a note from anywhere in Notes.'));
  },
  searchChanged() {
    this.$.searchBar.setQuery(String(this.search ?? ''));
    this.sayEmpty();
  },
  selectedIdChanged() {
    this.$.rows.refresh();
  },
  categoryChanged() {
    this.itemsChanged();
  },
  failedChanged() {
    this.$.alert.setFailed(!!this.failed);
  },
  loadedChanged() {
    this.$.loading.setShowing(!this.loaded);
    this.$.rows.setShowing(this.loaded);
    this.$.newNoteButton.setDisabled(!this.loaded);
    this.sayEmpty();
  },
} satisfies CodeBehind);
