import { type Component, type ComponentEvent } from '@duyojs/duyo';
import { loadAppData, saveAppData, t, tn } from '@pyxis/app-sdk';
import { nameWindow, onDestroy, view } from '@pyxis/app-sdk/duyo';
import { columnWidth, isNarrow, placePane, type Place, type SaveState } from '@pyxis/app-sdk/duyo/panes';
import spec from './ContactsApp.view.json';
import {
  AUTOSAVE_MS,
  CATEGORIES,
  PLACES,
  STORE,
  categoryCounts,
  categoryName,
  contactName,
  exportAllVCards,
  filterContacts,
  listSummary,
  newContact,
  parseVCards,
  subline,
  type Contact,
  type ContactsDoc,
} from './model';
import type { CodeBehind } from './ContactsApp.view.gen';
import './ContactList';
import './ContactDetail';
import './contacts.css';

/** The stack's panes, in order (places is 0). The contact is there while one is open. */
const LIST = 1;
const DETAIL = 2;
const NOTICE_MS = 4000;

/** A dialog or open menu has the keyboard: the app's shortcuts stand aside. */
function hasOpenModalOrPopup(): boolean {
  return Boolean(
    document.querySelector(
      '.mochi-dialog-overlay.open, [role="dialog"][aria-modal="true"]:not(.mochi-dialog):not([aria-hidden="true"]), .mochi-dropdown-trigger[aria-expanded="true"]'
    )
  );
}

/**
 * Contacts on Remochi's time line: places, the contacts in one, the open contact in front.
 * This kind owns the data, the selection, the filters and the persistence; the panes are
 * views of it. A change goes: handler -> `mutate` (new array, autosave scheduled) -> `sync`
 * (push what the panes show).
 */
export default view(spec, {
  create() {
    this.inherited();
    this.setAttributes({ 'data-window-id': this.windowId });
    this._saveTimer = null as ReturnType<typeof setTimeout> | null;
    this._saveSeq = 0;
    this._dirty = false;
    this._countsKey = '';
    this._noticeTimer = null as ReturnType<typeof setTimeout> | null;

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
      void this.persist(++(this._saveSeq as number));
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
      if (this._noticeTimer) clearTimeout(this._noticeTimer);
      flush();
    });

    void loadAppData<ContactsDoc>(STORE, { contacts: [] }).then((doc) => {
      if (this.destroyed) return;
      const first = doc.contacts[0];
      this.setContacts(doc.contacts);
      this.setLoaded(true);
      this.open(first?.id ?? null);
    });
    this.sync();
  },

  handleKeyDown(e: KeyboardEvent) {
    const target = e.target as HTMLElement | null;
    if (
      this.$.deleteDialog.getOpen() ||
      this.$.detail.$['menu']?.get('open') ||
      hasOpenModalOrPopup() ||
      target?.closest?.('.mochi-dialog-overlay, .mochi-contextual-popup')
    ) {
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && !e.altKey && key === 'n') {
      e.preventDefault();
      this.addContact();
    } else if (mod && !e.altKey && key === 'f') {
      e.preventDefault();
      if (isNarrow(this.$.stack)) this.showList();
      this.$.list.focusSearch();
    } else if (!mod && !e.altKey && e.key === 'Escape' && this.search !== '') {
      e.preventDefault();
      this.setSearch('');
      this.sync();
    }
  },

  addContact() {
    if (!this.loaded) return true;
    const c = newContact(this.category as string);
    // A search the new card doesn't match would hide it the moment it is made.
    if ((this.search as string).trim() !== '' && filterContacts([c], this.search, 'All').length === 0) {
      this.setSearch('');
    }
    this.mutate((prev: Contact[]) => [...prev, c]);
    this.open(c.id);
    this.$.detail.focusName();
    return true;
  },
  selectContact(_sender, event) {
    this.open(event['id']);
    return true;
  },
  /** The stack moved. Behind the list, the open contact waits at the right edge. */
  panelMoved(_sender, event) {
    if ((event['index'] as number) < DETAIL) this.showList(event['index'] as number);
    this.pushSaveStatus();
    return true;
  },
  comeForward() {
    placePane(this.$.stack, this.$.detailPanel, DETAIL, 'front');
    this.pushSaveStatus();
    return true;
  },
  showList(index = LIST) {
    placePane(this.$.stack, this.$.detailPanel, DETAIL, this.selected() ? 'waiting' : 'gone');
    this.$.stack.setActiveIndex(index);
  },
  pickPlace(sender: Component) {
    this.setCategory((sender['item'] as Place).id);
    // The open contact stays beside the list; one pane at a time shows what was picked.
    if (!this.selected() || isNarrow(this.$.stack)) this.showList();
    this.sync();
    return true;
  },
  setupPlace(_sender, event) {
    event['component'].setCurrent(event['item'].id === this.category);
    return true;
  },
  editContact(_sender: Component, event: ComponentEvent) {
    const id = this.selectedId as string | null;
    if (id === null) return true;
    const patch = event['patch'] as Partial<Contact>;
    this.mutate((prev: Contact[]) => prev.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: Date.now() } : c)));
    this.sync();
    return true;
  },
  /** A one-off file picker. */
  importPick() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.vcf,text/vcard,text/x-vcard';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      void file.text().then(
        (text) => {
          if (!this.destroyed) this.importText(text);
        },
        () => {
          if (!this.destroyed) this.say(t('Could not read that file.'));
        }
      );
    };
    input.click();
    return true;
  },
  importText(text: string) {
    const imported = parseVCards(text);
    if (imported.length === 0) {
      this.say(t('No contacts in that file'));
      return;
    }
    this.mutate((prev: Contact[]) => [...prev, ...imported]);
    this.say(tn(imported.length, { one: 'Imported {count} contact.', other: 'Imported {count} contacts.' }));
    this.open(imported[0]!.id);
  },
  /** A line over the first pane's actions, for as long as it takes to read. */
  say(words: string) {
    if (this._noticeTimer) clearTimeout(this._noticeTimer);
    this.setNotice(words);
    this._noticeTimer = setTimeout(() => {
      this._noticeTimer = null;
      if (!this.destroyed) this.setNotice('');
    }, NOTICE_MS);
  },
  noticeChanged() {
    this.$.noticeText.setContent(this.notice);
    this.$.noticeText.setShowing(this.notice !== '');
  },
  exportAll() {
    exportAllVCards(this.contacts);
    return true;
  },
  searchEdited(_sender, event) {
    this.setSearch(String(event['value'] ?? ''));
    this.sync();
    return true;
  },
  askDelete() {
    const c = this.selected() as Contact | null;
    if (!c) return true;
    const name = contactName(c);
    this.$.deleteDialog.setTitle(t('Delete {name}?', { name }));
    this.$.deleteText.setContent(
      t('{name} is removed from your address book in Pyxis storage. You can’t undo this.', { name })
    );
    this.$.deleteDialog.setOpen(true);
    return true;
  },
  deleteConfirmed() {
    const c = this.selected() as Contact | null;
    if (!c) return true;
    // The next contact down takes its place, as in any list; one pane at a time goes back to the list.
    const shown = filterContacts(this.contacts, this.search, this.category);
    const at = shown.findIndex((x) => x.id === c.id);
    const next = isNarrow(this.$.stack) ? null : (shown[at + 1] ?? shown[at - 1] ?? null);
    this.mutate((prev: Contact[]) => prev.filter((x) => x.id !== c.id));
    this.open(next?.id ?? null);
    return true;
  },
  retrySave() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    this._dirty = true;
    this.setSaveStatus('saving');
    void this.persist(++(this._saveSeq as number));
    return true;
  },

  /** Puts a contact in front, or nothing: then the list is. */
  open(id: string | null) {
    this.setSelectedId(id);
    placePane(this.$.stack, this.$.detailPanel, DETAIL, id === null ? 'gone' : 'front');
    this.sync();
  },
  selected() {
    return (this.contacts as Contact[]).find((c) => c.id === this.selectedId) ?? null;
  },

  /** Writes the address book; only the newest save says how it went. */
  async persist(seq: number) {
    let ok = false;
    try {
      ok = await saveAppData(STORE, { contacts: this.contacts } satisfies ContactsDoc);
    } catch {
      ok = false;
    }
    if (this.destroyed || seq !== this._saveSeq) return;
    this._dirty = !ok;
    this.setSaveStatus(ok ? 'saved' : 'error');
  },

  mutate(change: (prev: Contact[]) => Contact[]) {
    const next = change(this.contacts as Contact[]);
    this.setContacts(next);
    const seq = ++(this._saveSeq as number);
    this._dirty = true;
    this.setSaveStatus('saving');
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      void this.persist(seq);
    }, AUTOSAVE_MS);
  },

  /** One pane says a save failed: the one in front. */
  pushSaveStatus() {
    const { list, detail, stack } = this.$;
    const failed = this.saveStatus === 'error';
    const editing = stack.getActiveIndex() === DETAIL;
    detail.setSaveState((failed && !editing ? 'unsaved' : this.saveStatus) as SaveState);
    list.setFailed(failed && !editing);
  },

  /** Pushes what the panes show. Setting a value a pane already has changes nothing. */
  sync() {
    this.pushSaveStatus();
    const $ = this.$;
    const contacts = this.contacts as Contact[];
    const items = filterContacts(contacts, this.search, this.category);

    const counts = categoryCounts(contacts);
    const countsKey = JSON.stringify(counts);
    if (countsKey !== this._countsKey) {
      this._countsKey = countsKey;
      const place = (id: string): Place => ({ id, label: categoryName(id), count: counts[id] ?? 0 });
      $.places.setItems(PLACES.map(place));
      $.categories.setItems(CATEGORIES.map(place));
      $.total.setContent(contacts.length ? tn(contacts.length, { one: '{count} contact', other: '{count} contacts' }) : t('Nothing stored yet'));
      $.exportButton.setShowing(contacts.length > 0);
    }
    if (this._placed !== this.category) {
      this._placed = this.category;
      $.places.refresh();
      $.categories.refresh();
      $.listHeader.setContent(categoryName(this.category));
    }
    $.listSub.setContent(this.loaded ? listSummary(items.length, counts['Starred'] ?? 0, this.category, this.search) : '');
    $.list.setLoaded(this.loaded);
    $.list.setSearch(this.search);
    $.list.setItems(items);
    $.list.setSelectedId(this.selectedId);

    const open = this.selected() as Contact | null;
    $.detail.setContact(open);
    if (open) {
      $.detailHeader.setContent(contactName(open));
      $.detailSub.setContent(subline(open));
    }
    nameWindow(open?.name);
  },

  saveStatusChanged() {
    this.pushSaveStatus();
  },
} satisfies CodeBehind);
