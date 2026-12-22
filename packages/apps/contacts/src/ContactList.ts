import { t } from '@pyxis/app-sdk';
import { view } from '@pyxis/app-sdk/duyo';
import spec from './ContactList.view.json';
import type { Contact } from './model';
import type { CodeBehind } from './ContactList.view.gen';
import './Directory';

/**
 * The list pane under its Header: search, the A-Z directory, New Contact. State comes in
 * through its properties; what the user did goes out.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.$.searchBar.setPrompt(t('Search contacts…'));
    this.itemsChanged();
  },

  focusSearch() {
    this.$.searchBar.focusField();
  },
  add() {
    this.doAddContact();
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
  /** The island's own event, re-raised as the pane's. */
  directoryPicked(_sender, event) {
    this.doSelectContact({ id: event['id'] });
    return true;
  },

  itemsChanged() {
    const { loading, empty, directory, newButton } = this.$;
    const items = this.items as Contact[];
    loading.setShowing(!this.loaded);
    newButton.setDisabled(!this.loaded);
    empty.setShowing(this.loaded && items.length === 0);
    directory.setShowing(this.loaded && items.length > 0);
    directory.setItems(items);
    const searching = String(this.search).trim() !== '';
    this.$.emptyText.setContent(
      searching
        ? t('Search looks in names, email, phone, company and address.')
        : t('Add someone, or bring in a .vcf file from your phone or another address book with Import.')
    );
    this.$.emptyHint.setContent(
      searching ? t('Escape clears the search.') : t('Ctrl+N adds a contact from anywhere in Contacts.')
    );
  },
  loadedChanged() {
    this.itemsChanged();
  },
  searchChanged() {
    this.$.searchBar.setQuery(String(this.search ?? ''));
    this.itemsChanged();
  },
  selectedIdChanged() {
    this.$.directory.setSelectedId(this.selectedId);
  },
  failedChanged() {
    this.$.alert.setFailed(!!this.failed);
  },
} satisfies CodeBehind);
