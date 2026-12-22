import { t } from '@pyxis/app-sdk';
import { type Component } from '@duyojs/duyo';
import { focusPanelInput, onDestroy, view } from '@pyxis/app-sdk/duyo';
import spec from './ContactList.view.json';
import { CATEGORIES, type Contact } from './model';
import type { CodeBehind } from './ContactList.view.gen';
import type { PillItem } from './ContactPill';
import './ContactPill';
import './Directory';

/**
 * The directory panel: header, search, category pills, the A-Z list. State comes in
 * (`items`, `counts`, `category`, `selectedId`, `loaded`, `total`, `notice`); onAddContact,
 * onExportAll, onImportFile {text}, onSearchChange, onCategoryChange and onSelectContact go out.
 */

const NOTICE_MS = 4000;
export default view(spec, {
  create() {
    this.inherited();
    this._noticeTimer = null as ReturnType<typeof setTimeout> | null;
    onDestroy(this, () => {
      if (this._noticeTimer) clearTimeout(this._noticeTimer);
    });
    this.draw();
  },

  focusSearch() {
    focusPanelInput(this.$.search, true);
  },

  add() {
    this.doAddContact();
    return true;
  },
  exportAll() {
    this.doExportAll();
    return true;
  },
  /** A one-off file picker: the file's text goes up as onImportFile. */
  importPick() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.vcf,text/vcard,text/x-vcard';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      void file.text().then(
        (text) => {
          if (!this.destroyed) this.doImportFile({ text });
        },
        () => {
          if (!this.destroyed) this.setNotice(t('Could not read that file.'));
        }
      );
    };
    input.click();
    return true;
  },
  searchInput(_sender, event) {
    this.doSearchChange({ value: String(event['value'] ?? '') });
    return true;
  },
  toggleGroups() {
    this.setGroupsOpen(!this.groupsOpen);
    return true;
  },
  groupsOpenChanged() {
    this.$.switcher.addRemoveClass('expanded', this.groupsOpen);
    this.$.groupButton.setExpanded(this.groupsOpen);
    this.draw();
  },
  pickCategory(sender: Component) {
    this.doCategoryChange({ category: (sender['item'] as PillItem).id });
    return true;
  },
  /** The island's own event, re-raised as the panel's. */
  directoryPicked(_sender, event) {
    this.doSelectContact({ id: event['id'] });
    return true;
  },

  /** Takes any of `items`, `counts`, `category`, `search`, `selectedId`, `loaded`, `total`. */
  update(state: Record<string, unknown>) {
    for (const [key, value] of Object.entries(state)) this.set(key, value);
    this.draw();
  },

  noticeChanged() {
    const text = String(this.notice ?? '');
    this.$.notice.setContent(text);
    this.$.notice.setShowing(text !== '');
    if (this._noticeTimer) clearTimeout(this._noticeTimer);
    this._noticeTimer = null;
    if (text) {
      this._noticeTimer = setTimeout(() => {
        this._noticeTimer = null;
        if (!this.destroyed) this.setNotice('');
      }, NOTICE_MS);
    }
  },

  draw() {
    const { exportWrap, pills, loading, empty, emptyText, directory } = this.$;
    const items = this.items as Contact[];
    const counts = this.counts as Record<string, number>;
    const hasContacts = this.total > 0;
    const showFilters = hasContacts || !!this.search || this.category !== 'All';
    this.$.searchBar.setShowing(showFilters);
    this.$.emptyHeading.setShowing(!showFilters);
    this.$.switcher.setShowing(showFilters);
    const group = this.category !== 'All' && this.category !== 'Starred';
    this.$.groupButton.setContent(group ? this.category : t('Groups'));
    this.$.groupButton.setVariant(group ? 'blue' : 'normal');
    exportWrap.setShowing(hasContacts);
    pills.setItems(CATEGORIES.map((id): PillItem => ({ id, count: counts[id] ?? 0, active: id === this.category, expanded: this.groupsOpen })));
    loading.setShowing(!this.loaded);
    empty.setShowing(this.loaded && items.length === 0);
    emptyText.setContent(showFilters ? (this.search ? t('No matches') : t('No contacts')) : t('No contacts yet. Add a person or import a vCard.'));
    directory.setShowing(this.loaded && items.length > 0);
    directory.setItems(items);
    if (this.$.search.getValue() !== this.search) this.$.search.setValue(this.search as string);
    directory.setSelectedId(this.selectedId);
  },
} satisfies CodeBehind);
