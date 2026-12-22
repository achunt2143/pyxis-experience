import { t } from '@pyxis/app-sdk';
import { type Component } from '@duyojs/duyo';
import { focusPanelInput, onDestroy, view } from '@pyxis/app-sdk/duyo';
import spec from './NotesList.view.json';
import { CATEGORIES, earlierIndex, formatNoteStamp, type Note } from './model';
import type { CodeBehind } from './NotesList.view.gen';
import type { PillItem } from './NotePill';
import './NotePill';
import './NoteRow';

/**
 * The list panel: header, search, category pills, the notes. It holds no state of its own:
 * the app pushes `items`, `counts`, `category`, `search`, `selectedId`, `loaded` and `searching`
 * in, and the panel raises onAddNote / onSelectNote / onSearchChange / onCategoryChange out.
 */
export default view(spec, {
  create() {
    this.inherited();
    this._scrollTimer = null as ReturnType<typeof setTimeout> | null;
    // A note can stay open overnight. Use the next local midnight, including on DST days.
    const scheduleMidnight = () => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      return setTimeout(() => {
        if (this.destroyed) return;
        this._day = new Date().toDateString();
        this._earlier = earlierIndex(this.items as Note[]);
        this.$.rows.refresh();
        midnight = scheduleMidnight();
      }, next.getTime() - now.getTime());
    };
    let midnight = scheduleMidnight();
    onDestroy(this, () => {
      clearTimeout(midnight);
      if (this._scrollTimer) clearTimeout(this._scrollTimer);
    });
    this.refreshPills();
    this.searchChanged();
    this.itemsChanged();
    this.loadedChanged();
  },

  focusSearch() {
    focusPanelInput(this.$.search, true);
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

  // Events from inside the panel, re-raised as the panel's own (the app handles those).
  add() {
    this.doAddNote();
    return true;
  },
  searchInput(_sender, event) {
    this.doSearchChange({ value: String(event['value'] ?? '') });
    return true;
  },
  clearSearch() {
    this.doSearchChange({ value: '' });
    return true;
  },
  toggleFilters() {
    const open = !this.$.pills.getShowing();
    this.$.pills.setShowing(open);
    this.$.filterButton.setExpanded(open);
    return true;
  },
  pickCategory(sender: Component) {
    if (this.$.pills.getShowing()) {
      this.toggleFilters();
      document.querySelector<HTMLButtonElement>(`[data-duyo-id="${this.$.filterButton.id}"] button`)?.focus();
    }
    this.doCategoryChange({ category: (sender['item'] as PillItem).id });
    return true;
  },
  pickNote(sender: Component) {
    this.doSelectNote({ id: (sender['item'] as Note).id });
    return true;
  },
  /** Raised for every row on every refresh: where per-row state that is not the item is applied. */
  setupRow(_sender, event) {
    const row = event['component'];
    if (row._stamp !== event['item'].updatedAt || row._day !== this._day) {
      row._stamp = event['item'].updatedAt;
      row._day = this._day;
      row.$.date.setContent(formatNoteStamp(row._stamp));
    }
    event['component'].$.period.setContent(event['index'] === this._earlier ? t('Earlier') : '');
    event['component'].setSelected(event['item'].id === this.selectedId);
    return true;
  },

  // Published properties pushed in by the app.
  itemsChanged() {
    const { rows, count, filterButton, empty } = this.$;
    this._earlier = earlierIndex(this.items as Note[]);
    rows.setItems(this.items as Note[]);
    count.setContent(String(this.items.length));
    filterButton.setContent(t('{category} Notes', { category: this.category }));
    empty.setShowing(this.loaded && (this.items as Note[]).length === 0);
    const firstUse = !this.searching && this.category === 'All' && this.items.length === 0;
    this.$.searchBar.setShowing(!firstUse);
    this.$.filters.setShowing(!firstUse);
    if (firstUse && this.$.pills.getShowing()) this.toggleFilters();
    this.$.newNoteButton.setDisabled(!this.loaded);
    empty.setContent(this.searching ? t('No matches') : firstUse ? t('No notes yet. Start with a thought or a list.') : t('No notes'));
  },
  searchChanged() {
    const value = String(this.search ?? '');
    if (this.$.search.getValue() !== value) this.$.search.setValue(value);
    this.$.clearSearch.setShowing(value !== '');
  },
  selectedIdChanged() {
    this.$.rows.refresh();
  },
  categoryChanged() {
    this.refreshPills();
    this.itemsChanged();
  },
  countsChanged() {
    this.refreshPills();
  },
  searchingChanged() {
    this.itemsChanged();
  },
  loadedChanged() {
    this.$.loading.setShowing(!this.loaded);
    this.$.results.setShowing(this.loaded);
    this.itemsChanged();
  },

  refreshPills() {
    const counts = this.counts as Record<string, number>;
    this.$.pills.setItems(
      CATEGORIES.map((id): PillItem => ({ id, count: counts[id] ?? 0, active: id === this.category }))
    );
  },
} satisfies CodeBehind);
