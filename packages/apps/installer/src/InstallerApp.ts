import { type Component, type ComponentEvent } from '@duyojs/duyo';
import { errorReason, launchApp, t, type InstallerState, type InstallPhase, type PackageInfo } from '@pyxis/app-sdk';
import { bindInstaller, onDestroy, view } from '@pyxis/app-sdk/duyo';
import spec from './InstallerApp.view.json';
import {
  actionWord,
  formatSize,
  isInstallingPhase,
  listSections,
  makerOf,
  nameOf,
  percentOf,
  permissionLine,
  stepRows,
  summary,
  upgradeKindOf,
  type PermissionLine,
} from './model';
import type { CodeBehind } from './InstallerApp.view.gen';
import './FactRow';
import './PackageRow';
import './StepRow';
import './installer.css';

/** The stack's panels, in order. A later one is in the stack only once it has something to show. */
const PACKAGES = 0;
const PACKAGE = 1;
const INSTALL = 2;
const DONE = 3;

/**
 * App Installer: one line of panels. Packages lists what was found; picking one opens it beside
 * the list, with Install waiting at the right edge; the install runs in the next panel, and Done
 * arrives by itself. The installer state comes from the SDK's `bindInstaller`; this kind keeps
 * what is local to the window. While an install runs nothing behind it can be reached.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.setAttributes({ 'data-window-id': this.windowId });
    this._seen = new Map<InstallPhase, string>();
    this._target = null as PackageInfo | null; // what is being, or was just, installed
    this._drawn = {} as Record<string, string>;

    const fitColumns = () => this.$.stack.setPeek(Math.max(240, Math.min(320, Math.floor(window.innerWidth * 0.3))));
    fitColumns();
    window.addEventListener('resize', fitColumns);

    const onKeyDown = (e: KeyboardEvent) => {
      if (this.destroyed || this.$.removeDialog.getOpen()) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (this.isLocked()) return;
        if (this.isNarrow()) this.goTo(PACKAGES);
        this.searchField()?.focus();
        this.searchField()?.select();
      } else if (e.key === 'Escape' && this.query) {
        this.$.search.setValue('');
        this.setQuery('');
      }
    };
    document.addEventListener('keydown', onKeyDown);
    onDestroy(this, () => {
      window.removeEventListener('resize', fitColumns);
      document.removeEventListener('keydown', onKeyDown);
    });
    bindInstaller(this, 'installer'); // writes `installer`; installerChanged() syncs
    this.sync();
  },

  // ---- where we are ----
  state(): InstallerState | null {
    return this.installer as InstallerState | null;
  },
  /** The picked package as the latest scan has it. */
  selected(): PackageInfo | null {
    return this.state()?.packages.find((p: PackageInfo) => p.path === this.selectedPath) ?? null;
  },
  isLocked(): boolean {
    return Boolean(this.installing || isInstallingPhase(this.state()?.progress.phase));
  },
  isNarrow(): boolean {
    return window.innerWidth <= 768;
  },
  searchField(): HTMLInputElement | null {
    return document.querySelector<HTMLInputElement>(`[data-duyo-id="${this.$.packagesBody.id}"] input`);
  },
  /** Bring a panel to the front; the ones past it leave the stack. */
  goTo(index: number) {
    const { stack, packagePanel, installPanel, donePanel } = this.$;
    packagePanel.setShowing(index >= PACKAGE);
    installPanel.setShowing(index >= INSTALL);
    donePanel.setShowing(index >= DONE);
    stack.setUpcoming(index === PACKAGE ? 'installPanel' : '');
    stack.setActiveIndex(index);
  },
  /** A sliver or a grabber moved the stack. */
  panelMoved(_sender: Component, event: ComponentEvent) {
    const index = event['index'] as number;
    if (this.isLocked()) {
      this.$.stack.setActiveIndex(INSTALL);
      return true;
    }
    if (index < INSTALL && this._target) return this.leaveInstall(index);
    if (index === PACKAGES) this.closePackage();
    return true;
  },

  // ---- Packages ----
  searchInput(sender: Component) {
    this.setQuery(String(sender.get('value') ?? ''));
    return true;
  },
  setupRow(_sender: Component, event: ComponentEvent) {
    const row = event['component'];
    row.setCurrent((event['item'] as PackageInfo).path === this.selectedPath);
    return true;
  },
  pickRow(sender: Component) {
    if (this.isLocked()) return true;
    const pkg = sender.get('item') as PackageInfo | null;
    if (!pkg) return true;
    this.forgetInstall();
    this.setError('');
    this.setSelectedPath(pkg.path);
    this.goTo(PACKAGE);
    this.sync();
    return true;
  },
  rescanTap() {
    void this.state()?.refresh();
    return true;
  },
  closePackage() {
    this.setError('');
    this.setSelectedPath(null);
    this.goTo(PACKAGES);
    this.sync();
  },

  // ---- Install ----
  /** The Install button, the panel waiting at the right edge, and Retry all come here. */
  installTap() {
    const pkg = (this._target as PackageInfo | null) ?? this.selected();
    if (pkg && !this.isLocked()) void this.runInstall(pkg);
    return true;
  },
  async runInstall(pkg: PackageInfo) {
    const state = this.state();
    if (!state) return;
    this._target = pkg;
    (this._seen as Map<InstallPhase, string>).clear();
    this.setError('');
    this.setLaunched(false);
    this.setInstalling(true);
    this.goTo(INSTALL);
    this.sync();
    let done = false;
    try {
      done = Boolean(await state.install(pkg, upgradeKindOf(pkg) === 'reinstall'));
    } finally {
      if (!this.destroyed) {
        this.setInstalling(false);
        if (done) this.goTo(DONE);
        this.sync();
      }
    }
  },
  forgetInstall() {
    this._target = null;
    (this._seen as Map<InstallPhase, string>).clear();
    this.setLaunched(false);
    if (this.state()?.progress.phase !== 'idle') this.state()?.reset();
  },
  /** Back from Install or Done: what it said is over, and what is installed may have changed. */
  leaveInstall(index: number) {
    this.forgetInstall();
    if (index === PACKAGE && this.selected()) {
      this.setError('');
      this.goTo(PACKAGE);
      this.sync();
    } else {
      this.closePackage();
    }
    void this.state()?.refresh();
    return true;
  },
  startOver() {
    return this.leaveInstall(PACKAGES);
  },

  // ---- open and remove ----
  async openTap() {
    const pkg = (this._target as PackageInfo | null) ?? this.selected();
    if (!pkg || this.launching || this.launched) return true;
    const name = nameOf(pkg);
    this.setError('');
    this.setLaunching(true);
    let error = '';
    try {
      if (!(await launchApp(pkg.package))) error = t('Could not open {name}.', { name });
    } catch (err) {
      error = t('Could not open {name}: {reason}', { name, reason: errorReason(err) });
    }
    if (this.destroyed) return true;
    this.setLaunching(false);
    this.setLaunched(!error && this._target !== null);
    this.setError(error);
    return true;
  },
  askRemove() {
    const pkg = this.selected();
    if (!pkg || this.removing) return true;
    this.$.removeText.setNames({ name: nameOf(pkg) });
    this.$.removeDialog.setOpen(true);
    return true;
  },
  async removeConfirmed() {
    const pkg = this.selected();
    const state = this.state();
    if (!pkg || !state || this.removing) return true;
    const name = nameOf(pkg);
    this.setError('');
    this.setRemoving(true);
    let error = '';
    try {
      if (!(await state.remove(pkg.package))) error = t('Could not remove {name}.', { name });
    } catch (err) {
      error = t('Could not remove {name}: {reason}', { name, reason: errorReason(err) });
    }
    if (this.destroyed) return true;
    this.setRemoving(false);
    if (error) {
      this.setError(error);
    } else {
      this.closePackage();
      void state.refresh();
    }
    return true;
  },

  // ---- drawing ----
  installerChanged() {
    const progress = this.state()?.progress;
    if (progress && isInstallingPhase(progress.phase)) {
      (this._seen as Map<InstallPhase, string>).set(progress.phase, progress.message);
    }
    this.sync();
  },
  queryChanged() {
    this.sync();
  },
  selectedPathChanged() {
    this.sync();
  },
  launchingChanged() {
    this.sync();
  },
  launchedChanged() {
    this.sync();
  },
  removingChanged() {
    this.sync();
  },
  installingChanged() {
    this.sync();
  },
  errorChanged() {
    this.sync();
  },

  /** Give a list its rows only when they changed: a progress signal must not redraw the packages. */
  setRows(name: 'permissions' | 'facts' | 'steps', rows: unknown[]) {
    const drawn = this._drawn as Record<string, string>;
    const key = JSON.stringify(rows);
    if (drawn[name] === key) return;
    drawn[name] = key;
    this.$[name].setItems(rows);
  },
  say(name: 'note' | 'packageError' | 'description' | 'installError' | 'launchError', text: string) {
    this.$[name].setContent(text);
    this.$[name].setShowing(text !== '');
  },

  sync() {
    if (!this.state()) return;
    this.syncPackages();
    this.syncPackage();
    this.syncInstall();
    this.syncDone();
    const locked = this.isLocked();
    for (const name of ['packagesBody', 'packagesFoot', 'packageBody', 'packageFoot'] as const) {
      this.$[name].addRemoveClass('inst-locked', locked);
      this.$[name].setAttributes({ inert: locked });
    }
  },
  syncPackages() {
    const state = this.state()!;
    const { available, installed } = listSections(state.packages, this.query as string);
    const $ = this.$;
    $.summary.setContent(state.loading && state.packages.length === 0 ? t('Looking for packages…') : summary(state.packages));
    let note = '';
    // A failed removal is said beside the package it was about, not here as well.
    if (state.error && this.selectedPath === null) note = state.error;
    else if (state.packages.length === 0) note = state.loading ? '' : t('No packages found. Put one on a USB drive, then rescan.');
    else if (available.length + installed.length === 0) note = t('No matches');
    this.say('note', note);
    $.note.addRemoveClass('inst-error', note !== '' && note === state.error);
    $.availableLabel.setShowing(available.length > 0);
    $.installedLabel.setShowing(installed.length > 0);
    const drawn = this._drawn as Record<string, string>;
    const key = JSON.stringify([available, installed]);
    if (drawn['packages'] !== key) {
      drawn['packages'] = key;
      $.available.setItems(available);
      $.installed.setItems(installed);
    }
    if (drawn['current'] !== `${this.selectedPath}`) {
      drawn['current'] = `${this.selectedPath}`;
      $.available.refresh();
      $.installed.refresh();
    }
    $.rescan.setDisabled(state.loading);
  },
  syncPackage() {
    const pkg = this.selected();
    if (!pkg) return;
    const kind = upgradeKindOf(pkg);
    const $ = this.$;
    const name = nameOf(pkg);
    $.packageHeader.setContent(name);
    $.packageSub.setContent([pkg.version, makerOf(pkg)].filter(Boolean).join(' · '));
    this.say('packageError', this._target ? '' : (this.error as string));
    this.say('description', pkg.description);
    $.older.setShowing(kind === 'downgrade');

    const asked: PermissionLine[] = (pkg.requiredPermissions ?? []).map(permissionLine);
    // `network` and `network.read` read the same: say each thing once.
    const lines = asked.filter((line, i) => asked.findIndex((other) => other.name === line.name) === i);
    this.setRows('permissions', lines.map((line) => ({ name: line.name, value: line.allowed ? t('Allowed') : t('Not allowed') })));
    $.permissions.setShowing(lines.length > 0);
    $.noPermissions.setShowing(lines.length === 0);

    this.setRows('facts', [
      ...(pkg.installedVersion ? [{ name: t('Installed'), value: pkg.installedVersion }] : []),
      ...(pkg.signed === undefined ? [] : [{ name: t('Signature'), value: pkg.signed === true ? t('Verified') : pkg.signed === 'bad' ? t('Does not match') : t('None') }]),
      { name: t('Size'), value: formatSize(pkg.installedSize) },
      { name: t('Type'), value: pkg.appType === 'native' ? t('Native app') : pkg.appType === 'web' ? t('Web app') : t('Package') },
      { name: t('Identifier'), value: pkg.package },
      { name: t('File'), value: pkg.path },
    ]);

    // Beside an install or its result, the buttons in front are the ones that count.
    $.packageFoot.setShowing(this._target === null);
    const has = Boolean(pkg.installedVersion);
    const word = actionWord(pkg);
    $.remove.setShowing(has);
    $.remove.setDisabled(Boolean(this.removing));
    $.remove.setContent(this.removing ? t('Removing…') : t('Remove'));
    $.open.setShowing(has && pkg.appType !== null);
    $.open.setDisabled(Boolean(this.launching || this.removing));
    $.install.setContent(word);
    $.install.setDisabled(Boolean(this.removing));
    if (!this._target) {
      $.installHeader.setContent(word);
      $.installPanel.setSequence({ index: 3, label: pkg.version });
      $.installPanel.setPeekLabel(`${word}, ${name} ${pkg.version}`);
      $.installSub.setContent(`${name} ${pkg.version}`);
    }
  },
  syncInstall() {
    const { progress, installError } = this.state()!;
    const rows = stepRows(progress, this._seen as Map<InstallPhase, string>);
    const failed = progress.phase === 'failed';
    this.setRows('steps', rows);
    this.$.bar.setValue(percentOf(rows));
    this.$.bar.setColor(failed ? 'red' : 'blue');
    this.say('installError', failed ? (installError ?? progress.message) : '');
    this.$.retry.setShowing(failed);
  },
  syncDone() {
    const result = this.state()!.result;
    if (!result) return;
    const $ = this.$;
    const name = result.title ?? result.package;
    $.doneSub.setContent(t('{name} {version} installed', { name, version: result.version }));
    $.doneText.setContent(result.launchable ? t('It is in the launcher.') : t('It has no window to open.'));
    this.say('launchError', this._target ? (this.error as string) : '');
    $.log.setContent(result.log ?? '');
    $.log.setShowing(Boolean(result.log));
    $.logLabel.setShowing(Boolean(result.log));
    $.openDone.setShowing(result.launchable);
    $.openDone.setDisabled(Boolean(this.launching || this.launched));
    $.openDone.setContent(this.launched ? t('Opened') : this.launching ? t('Opening…') : t('Open'));
  },
} satisfies CodeBehind);
