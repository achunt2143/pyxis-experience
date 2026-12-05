import { view, type Component, type ComponentEvent } from '@duyojs/duyo';
import spec from './FilesBrowser.view.json';
import type { CodeBehind } from './FilesBrowser.view.gen';
import { getCrumbsForPath, isReadOnly, type DirState, type FsEntry, type SortBy } from './model';
import type { CrumbItem } from './FilesCrumb';
import './FilesCrumb';
import './ListingKind';

const SORT_LABELS: Record<SortBy, string> = { name: 'Name', size: 'Size', modified: 'Modified', type: 'Type' };

/**
 * The folder panel: the folder's name, breadcrumbs and search, a status line, the listing, and at
 * the bottom the Go and View menus and New Folder. It keeps no state of its own besides what the
 * controls show: the app pushes `folder`, `canBack`, `canForward`, `viewMode`, `sortBy`/`sortOrder`,
 * `showHidden`, `query`, `busy`, `dir` (loading, error or entries), `entries` (already filtered and
 * sorted) and `selectedPath`; every control raises an event the app handles. The menus list only
 * what applies right now (a Remochi popup action has no disabled state), built when they open.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.folderChanged();
    this.updateStatus();
    this.updateBody();
  },

  /** remochi's Button takes aria attributes as props, which a Duyo kind cannot pass: set them on the element. */
  rendered() {
    this.inherited();
    const label = (component: Component, text: string) =>
      document.querySelector(`[data-duyo-id="${component.id}"] button`)?.setAttribute('aria-label', text);
    label(this.$.placesBtn, 'Places');
    label(this.$.goButton, 'Go menu');
    label(this.$.viewButton, 'View menu');
  },

  focusSearch() {
    const input = document.querySelector<HTMLInputElement>(
      `input[data-duyo-id="${this.$.search.id}"], [data-duyo-id="${this.$.search.id}"] input`
    );
    input?.focus();
    input?.select();
  },

  // Events from the controls, re-raised for the app.
  openPlaces() {
    this.doOpenPlaces();
    return true;
  },
  pickCrumb(sender: Component) {
    this.doNavigate({ path: (sender['item'] as CrumbItem).path });
    return true;
  },
  searchInput(_sender, event) {
    this.doSearch({ value: String(event['value'] ?? '') });
    return true;
  },
  clearSearch() {
    this.doSearch({ value: '' });
    return true;
  },

  /** Opened a tick later: the popup closes on any click outside it, the opening one included. */
  openGoMenu() {
    const actions: Array<{ label: string; action: string }> = [];
    if (this.canBack) actions.push({ label: 'Back', action: 'back' });
    if (this.canForward) actions.push({ label: 'Forward', action: 'forward' });
    const folder = this.folder as string;
    if (folder !== '/' && folder !== '~') actions.push({ label: 'Parent Folder', action: 'up' });
    actions.push({ label: 'Refresh', action: 'reload' });
    this.$.goMenu.setActions(actions);
    this.openMenu(this.$.goMenu);
    return true;
  },
  openViewMenu() {
    const by = this.sortBy as SortBy;
    const arrow = this.sortOrder === 'asc' ? '↑' : '↓';
    const actions: Array<{ label: string; action: string }> = [
      this.viewMode === 'list'
        ? { label: 'Show as Grid', action: 'grid' }
        : { label: 'Show as List', action: 'list' },
    ];
    for (const key of Object.keys(SORT_LABELS) as SortBy[]) {
      actions.push({
        label: `Sort by ${SORT_LABELS[key]}${key === by ? ` ${arrow}` : ''}`,
        action: `sort:${key}`,
      });
    }
    actions.push({ label: this.showHidden ? 'Hide Hidden Files' : 'Show Hidden Files', action: 'hidden' });
    this.$.viewMenu.setActions(actions);
    this.openMenu(this.$.viewMenu);
    return true;
  },
  openMenu(menu: Component) {
    setTimeout(() => {
      if (!this.destroyed) (menu as Component & { setOpen(open: boolean): void }).setOpen(true);
    }, 0);
  },
  menuAction(sender: Component, event: ComponentEvent) {
    (sender as Component & { setOpen(open: boolean): void }).setOpen(false);
    const action = String(event['action']);
    if (action === 'back') this.doGoBack();
    else if (action === 'forward') this.doGoForward();
    else if (action === 'up') this.doGoUp();
    else if (action === 'reload') this.doReload();
    else if (action === 'list' || action === 'grid') this.doViewMode({ mode: action });
    else if (action === 'hidden') this.doToggleHidden();
    else if (action.startsWith('sort:')) this.doPickSort({ sortBy: action.slice(5) });
    return true;
  },
  newFolder() {
    this.doNewFolder();
    return true;
  },
  reload() {
    this.doReload();
    return true;
  },
  requestUnlock() {
    this.doRequestUnlock();
    return true;
  },
  revokeUnlock() {
    this.doRevokeUnlock();
    return true;
  },
  openEntry(_sender, event) {
    this.doOpenEntry({ entry: event['entry'] });
    return true;
  },
  entryMenu(_sender, event) {
    this.doEntryMenu({ entry: event['entry'], rect: event['rect'] });
    return true;
  },
  renameEntry(_sender, event) {
    this.doRenameEntry({ entry: event['entry'] });
    return true;
  },
  deleteEntry(_sender, event) {
    this.doDeleteEntry({ entry: event['entry'] });
    return true;
  },

  // Published properties pushed in by the app.
  folderChanged() {
    const path = this.folder as string;
    const crumbs = getCrumbsForPath(path);
    this.$.header.setContent(crumbs[crumbs.length - 1]?.label ?? 'Browse');
    this.$.crumbs.setItems(
      crumbs.map((c, i): CrumbItem => ({ ...c, first: i === 0, last: i === crumbs.length - 1 }))
    );
    this.updateStatus();
    this.updateNewFolder();
  },
  viewModeChanged() {
    this.$.listing.setViewMode(this.viewMode);
  },
  queryChanged() {
    const query = this.query as string;
    this.$.search.setValue(query);
    this.$.clearSearch.setShowing(query !== '');
    this.updateStatus();
    this.updateBody();
  },
  busyChanged() {
    this.updateNewFolder();
  },
  dirChanged() {
    this.updateNewFolder();
    this.updateBody();
  },
  entriesChanged() {
    this.$.listing.setEntries(this.entries as FsEntry[]);
    this.updateStatus();
    this.updateBody();
  },
  selectedPathChanged() {
    this.$.listing.setSelectedPath(this.selectedPath as string | null);
  },
  privilegedChanged() {
    this.updateStatus();
    this.updateNewFolder();
  },

  updateNewFolder() {
    const dir = this.dir as DirState | null;
    const outsideHome = isReadOnly(this.folder as string);
    const readOnly = outsideHome && !this.privileged;
    this.$.newFolder.setDisabled(!!this.busy || readOnly || !!dir?.error);
  },
  updateStatus() {
    const count = (this.entries as FsEntry[]).length;
    const query = this.query as string;
    const outsideHome = isReadOnly(this.folder as string);
    const privileged = !!this.privileged;
    const suffix = outsideHome
      ? privileged
        ? ' · Privileged access unlocked'
        : ' · Read-only: outside your home, files can be opened but not changed'
      : '';
    this.$.status.setContent(
      `${count} ${count === 1 ? 'item' : 'items'}` +
        (query ? ` matching "${query}"` : '') +
        suffix
    );
    this.$.unlockBtn.setShowing(outsideHome && !privileged);
    this.$.lockBtn.setShowing(outsideHome && privileged);
  },
  /** One of loading / error / empty / listing, in the order the React panel tested them. */
  updateBody() {
    const dir = this.dir as DirState | null;
    const count = (this.entries as FsEntry[]).length;
    const loading = !!dir?.loading;
    const error = !loading && !!dir?.error;
    const empty = !loading && !error && count === 0;
    const { loading: l, error: e, empty: m, listing } = this.$;
    l.setShowing(loading);
    e.setShowing(error);
    m.setShowing(empty);
    listing.setShowing(!loading && !error && !empty);
    if (error) this.$.errorText.setContent(dir?.error ?? '');
    const searching = this.query !== '';
    this.$.emptyTitle.setContent(searching ? 'No matching files found' : 'This folder is empty');
    this.$.emptyHint.setContent(searching ? 'Try clearing your search query' : 'Create a new folder or add files here');
  },
} satisfies CodeBehind);
