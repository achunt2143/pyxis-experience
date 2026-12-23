import { type Component } from '@duyojs/duyo';
import {
  SETUP_STEPS,
  createFirstBootAccount,
  deriveUserName,
  getClock,
  getSetupMode,
  listSetupDisks,
  listSetupKeyboards,
  listSetupLanguages,
  listTimezones,
  onSetupFinished,
  onSetupProgress,
  powerCall,
  setupErrorText,
  startInstall,
  type SetupChoice,
  type SetupDisk,
  type SetupMode,
  type SetupStep,
  t,
} from '@pyxis/app-sdk';
import { SetupGlyph } from '@pyxis/app-sdk/glyphs';
import { onDestroy, registerIcons, view } from '@pyxis/app-sdk/duyo';
import { CircleCheck, RotateCcw, ShieldAlert, TriangleAlert } from 'lucide-react';
import spec from './SetupApp.view.json';
import {
  accountProblem,
  canAdvance,
  confirmMatches,
  diskDetail,
  diskName,
  diskUsable,
  diskWhyNot,
  emptyForm,
  encryptionProblem,
  filterZones,
  pagesFor,
  stepsFor,
  userNameProblem,
  windowTitle,
  zoneCity,
  zoneRegion,
  type Form,
  type PageId,
} from './model';
import type { CodeBehind } from './SetupApp.view.gen';
import type { ChoiceInfo } from './ChoicePage';
import './WelcomePage';
import './ChoicePage';
import './EncryptionPage';
import './AccountPage';
import './SummaryPage';
import './ProgressPage';
import './DonePage';
import './setup.css';

registerIcons({ SetupGlyph, CircleCheck, RotateCcw, ShieldAlert, TriangleAlert });

type Phase = 'loading' | 'ready' | 'unavailable' | 'installed';

/** Everything the window knows. Plain data in one object: `sync()` draws it. */
interface State {
  phase: Phase;
  mode: SetupMode | null;
  version: string;
  page: PageId;
  form: Form;
  languages: SetupChoice[];
  keyboards: SetupChoice[];
  zones: string[];
  disks: SetupDisk[];
  disksLoading: boolean;
  disksError: string;
  listsError: string;
  keyboardSearch: string;
  zoneSearch: string;
  touchedAccount: boolean;
  /** An install or account creation is in flight (the call, or the work after it). */
  running: boolean;
  /** The Summary's button was pressed and the call hasn't answered. */
  starting: boolean;
  summaryError: string;
  /** Next (or Finish) was pressed on this page while it wasn't ready: show why. */
  tried: PageId | null;
  step: SetupStep | null;
  progress: number;
  failure: string;
  restarting: boolean;
  restartError: string;
}

const ALL_PAGES: PageId[] = [
  'welcome', 'language', 'keyboard', 'disk', 'encryption', 'account', 'timezone', 'summary', 'progress', 'done',
];

/**
 * Setup (Install Pyxis in live mode, Welcome to Pyxis at first boot) over `org.pyxis.setup`,
 * drawn with Remochi as the App Installer is: a Repanel with a Header, the Welcome page, a
 * remochi.Wizard for the choices (its own steps, Back, Next, Cancel and Finish), then the
 * progress and done pages. Pages are dumb views the app pushes `info` into; the app owns the
 * form, the lists, the walk (`pagesFor`) and the install. Only the current page is marked
 * `data-setup-page`, and only it is pushed to.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.setAttributes({ 'data-window-id': this.windowId });
    this._st = {
      phase: 'loading',
      mode: null,
      version: '',
      page: 'welcome',
      form: emptyForm(),
      languages: [],
      keyboards: [],
      zones: [],
      disks: [],
      disksLoading: false,
      disksError: '',
      listsError: '',
      keyboardSearch: '',
      zoneSearch: '',
      touchedAccount: false,
      running: false,
      starting: false,
      summaryError: '',
      tried: null,
      step: null,
      progress: 0,
      failure: '',
      restarting: false,
      restartError: '',
    } satisfies State;
    const offs = [
      onSetupProgress((e) => {
        const st = this._st as State;
        if (!st.running) return;
        st.step = e.step;
        st.progress = e.progress;
        this.sync();
      }),
      onSetupFinished((e) => {
        const st = this._st as State;
        if (!st.running) return;
        st.running = false;
        if (e.ok) {
          st.page = 'done';
          st.progress = 1;
        } else {
          st.failure = e.error || t('The install stopped before it finished.');
        }
        this.sync();
      }),
    ];
    onDestroy(this, () => offs.forEach((off) => off()));
    this.sync();
    void this.load();
  },

  // ---- loading ----
  async load() {
    const st = this._st as State;
    st.phase = 'loading';
    this.sync();
    const info = await getSetupMode();
    if (this.destroyed) return true;
    if (!info) {
      st.phase = 'unavailable';
    } else if (info.mode === 'installed') {
      st.mode = 'installed';
      st.phase = 'installed';
    } else {
      st.mode = info.mode;
      st.version = info.version;
      if (info.mode === 'first-boot') this.dropLiveSteps();
      st.phase = 'ready';
      st.page = 'welcome';
      this.sync();
      await this.loadLists();
      return true;
    }
    this.sync();
    return true;
  },

  async loadLists() {
    const st = this._st as State;
    const [languages, keyboards, zones, clock] = await Promise.allSettled([
      listSetupLanguages(),
      listSetupKeyboards(),
      listTimezones(),
      getClock(),
    ]);
    if (this.destroyed) return;
    const failed: string[] = [];
    if (languages.status === 'fulfilled') st.languages = languages.value;
    else failed.push(setupErrorText(languages.reason));
    if (keyboards.status === 'fulfilled') st.keyboards = keyboards.value;
    else failed.push(setupErrorText(keyboards.reason));
    if (zones.status === 'fulfilled') st.zones = zones.value.map((z) => z.id).sort();
    st.listsError = failed[0] ?? '';
    const f = st.form;
    const pick = (list: SetupChoice[], want: string) => (list.find((c) => c.id === want) ?? list[0])?.id ?? '';
    if (f.language === '') f.language = pick(st.languages, 'en_US.UTF-8');
    if (f.keyboard === '') f.keyboard = pick(st.keyboards, 'us');
    const here = clock.status === 'fulfilled' ? clock.value?.timezone : undefined;
    if (f.timezone === '' && here && st.zones.includes(here)) f.timezone = here;
    this.sync();
    if (st.mode === 'live') await this.loadDisks();
  },

  async loadDisks() {
    const st = this._st as State;
    st.disksLoading = true;
    st.disksError = '';
    this.sync();
    try {
      st.disks = await listSetupDisks();
    } catch (err) {
      st.disks = [];
      st.disksError = setupErrorText(err);
    }
    if (this.destroyed) return true;
    st.disksLoading = false;
    // A disk that went away (or became unusable) can't stay chosen.
    if (!diskUsable(st.disks.find((d) => d.id === st.form.diskId))) st.form.diskId = '';
    this.sync();
    return true;
  },

  // ---- navigation ----
  walk(): PageId[] {
    const st = this._st as State;
    return st.mode === 'live' || st.mode === 'first-boot' ? pagesFor(st.mode) : [];
  },
  /** The Wizard's pages, in its step order. */
  wizardPages(): PageId[] {
    const st = this._st as State;
    const all: PageId[] = st.mode === 'live' || st.mode === 'first-boot' ? pagesFor(st.mode) : [];
    return all.filter((p) => p !== 'welcome');
  },
  /**
   * The Wizard draws every WizardStep child (hidden or not), so first boot, which has no disk
   * to choose, loses the Disk and Encryption steps for good.
   */
  dropLiveSteps() {
    const $ = this.$ as unknown as Record<string, Component | undefined>;
    for (const name of ['diskStep', 'encryptionStep']) {
      const step = $[name];
      if (step && !step.destroyed) step.destroy();
    }
  },
  start() {
    const st = this._st as State;
    st.page = this.wizardPages()[0] ?? 'welcome';
    st.tried = null;
    this.sync();
    return true;
  },
  cancelWizard() {
    const st = this._st as State;
    if (st.running) return true;
    st.page = 'welcome';
    st.tried = null;
    this.sync();
    return true;
  },
  /**
   * The Wizard's Next and Finish. True blocks it. A page that isn't ready stays and says why;
   * Finish on the review starts the work itself (the Wizard never "completes").
   */
  guardNext(_sender: Component, event) {
    const st = this._st as State;
    const page = this.wizardPages()[event['index'] as number];
    if (!page || st.running) return true;
    if (page === 'summary') {
      const disk = st.disks.find((d) => d.id === st.form.diskId);
      if (st.mode === 'live' && !confirmMatches(st.form.confirm, disk)) {
        st.tried = 'summary';
        this.sync();
      } else {
        void this.go();
      }
      return true;
    }
    if (!canAdvance(page, st.form, st.disks)) {
      st.tried = page;
      if (page === 'account') st.touchedAccount = true;
      this.sync();
      return true;
    }
    if (page === 'account') st.touchedAccount = true;
    return false;
  },
  /** Next, Back or a tap on an earlier step in the Wizard's header. */
  stepped(_sender: Component, event) {
    const st = this._st as State;
    const page = this.wizardPages()[event['step'] as number];
    if (page && !st.running) {
      st.page = page;
      st.summaryError = '';
      st.tried = null;
    }
    this.sync();
    return true;
  },
  backToSummary() {
    const st = this._st as State;
    st.running = false;
    st.failure = '';
    st.step = null;
    st.progress = 0;
    st.page = 'summary';
    this.sync();
    return true;
  },
  tryPyxis() {
    this.doClose();
    return true;
  },
  noticeTap() {
    const st = this._st as State;
    if (st.phase === 'unavailable') void this.load();
    else this.doClose();
    return true;
  },

  // ---- the form ----
  pickLanguage(_s: Component, event) {
    (this._st as State).form.language = String(event['id']);
    this.sync();
    return true;
  },
  pickKeyboard(_s: Component, event) {
    (this._st as State).form.keyboard = String(event['id']);
    this.sync();
    return true;
  },
  searchKeyboard(_s: Component, event) {
    (this._st as State).keyboardSearch = String(event['value'] ?? '');
    this.sync();
    return true;
  },
  pickDisk(_s: Component, event) {
    const st = this._st as State;
    const disk = st.disks.find((d) => d.id === event['id']);
    if (diskUsable(disk)) {
      if (st.form.diskId !== disk.id) st.form.confirm = '';
      st.form.diskId = disk.id;
    }
    this.sync();
    return true;
  },
  pickTimezone(_s: Component, event) {
    (this._st as State).form.timezone = String(event['id']);
    this.sync();
    return true;
  },
  searchTimezone(_s: Component, event) {
    (this._st as State).zoneSearch = String(event['value'] ?? '');
    this.sync();
    return true;
  },
  toggleEncryption(_s: Component, event) {
    const f = (this._st as State).form;
    f.encrypt = Boolean(event['value']);
    if (!f.encrypt) {
      f.passphrase = '';
      f.passphrase2 = '';
    }
    this.sync();
    return true;
  },
  /** Text from the Encryption and Account pages. */
  fieldText(_s: Component, event) {
    const st = this._st as State;
    const f = st.form;
    const value = String(event['value'] ?? '');
    switch (event['field']) {
      case 'passphrase':
        f.passphrase = value;
        break;
      case 'passphrase2':
        f.passphrase2 = value;
        break;
      case 'fullName':
        f.fullName = value;
        if (!f.userNameEdited) f.userName = deriveUserName(value);
        st.touchedAccount = true;
        break;
      case 'userName':
        f.userName = value;
        f.userNameEdited = value !== '';
        if (value === '') f.userName = deriveUserName(f.fullName);
        st.touchedAccount = true;
        break;
      case 'password':
        f.password = value;
        st.touchedAccount = true;
        break;
      case 'password2':
        f.password2 = value;
        st.touchedAccount = true;
        break;
    }
    this.sync();
    return true;
  },
  confirmText(_s: Component, event) {
    (this._st as State).form.confirm = String(event['value'] ?? '');
    this.sync();
    return true;
  },

  // ---- the work ----
  async go() {
    const st = this._st as State;
    const f = st.form;
    if (st.running || st.starting) return true;
    const live = st.mode === 'live';
    const disk = st.disks.find((d) => d.id === f.diskId);
    if (live && (!diskUsable(disk) || !confirmMatches(f.confirm, disk))) return true;
    const account = { name: f.userName, fullName: f.fullName.trim(), password: f.password };
    st.starting = true;
    st.summaryError = '';
    this.sync();
    try {
      if (live && disk) {
        // Signals may beat the answer, so the page changes first and goes back on a refusal.
        st.running = true;
        st.failure = '';
        st.step = null;
        st.progress = 0;
        st.page = 'progress';
        this.sync();
        await startInstall({
          diskId: disk.id,
          confirm: f.confirm,
          account,
          timezone: f.timezone,
          keyboard: f.keyboard,
          language: f.language,
          encryption: f.encrypt ? { passphrase: f.passphrase } : null,
        });
      } else {
        st.running = true;
        st.page = 'progress';
        st.step = 'account';
        this.sync();
        await createFirstBootAccount({ account, timezone: f.timezone, keyboard: f.keyboard, language: f.language });
        if (this.destroyed) return true;
        st.running = false;
        st.progress = 1;
        st.page = 'done';
        st.starting = false;
        this.sync();
        await this.restart();
        return true;
      }
    } catch (err) {
      if (this.destroyed) return true;
      st.running = false;
      st.page = 'summary';
      st.summaryError = setupErrorText(err);
    }
    if (!this.destroyed) {
      st.starting = false;
      this.sync();
    }
    return true;
  },

  async restart() {
    const st = this._st as State;
    if (st.restarting) return true;
    st.restarting = true;
    st.restartError = '';
    this.sync();
    try {
      const res = await powerCall('reboot');
      if (!res.success) throw new Error('The computer did not accept the restart request. Restart it by hand.');
    } catch (err) {
      st.restarting = false;
      st.restartError = setupErrorText(err);
    }
    if (!this.destroyed) this.sync();
    return true;
  },

  // ---- drawing ----
  /** Show `page` (in the Wizard, or on its own) and mark it; hide the rest. */
  showOnly(page: PageId | 'notice') {
    const $ = this.$ as unknown as Record<string, Component | undefined>;
    const live = (c: Component | undefined): c is Component => c !== undefined && !c.destroyed;
    // A page that was just left goes back to empty, so nothing it said (an error) is left in
    // the document for a suite or a reader to find on a page nobody is looking at.
    const left = this._shown as PageId | undefined;
    if (left && left !== page) {
      const c = $[left];
      if (live(c)) c.set('info', {});
    }
    this._shown = page === 'notice' ? undefined : page;
    for (const name of ALL_PAGES) {
      const c = $[name];
      if (live(c)) c.setAttributes(name === page ? { 'data-setup-page': name } : {});
    }
    const inWizard = page !== 'notice' && this.wizardPages().includes(page);
    $['notice']!.setShowing(page === 'notice');
    $['welcome']!.setShowing(page === 'welcome');
    $['wizard']!.setShowing(inWizard);
    $['progress']!.setShowing(page === 'progress');
    $['done']!.setShowing(page === 'done');
    if (inWizard) {
      const at = this.wizardPages().indexOf(page);
      if ($['wizard']!.get('step') !== at) $['wizard']!.set('step', at);
    }
  },

  sync() {
    const st = this._st as State;
    const $ = this.$;
    $.title.setContent(st.page === 'summary' ? t('Review') : windowTitle(st.mode));
    document.title = windowTitle(st.mode);

    if (st.phase !== 'ready') {
      this.showOnly('notice');
      const unavailable = st.phase === 'unavailable';
      $.noticeTitle.setContent(
        st.phase === 'loading' ? t('One moment…') : unavailable ? t('Setup is not available') : t('Pyxis is already installed')
      );
      $.noticeText.setContent(
        st.phase === 'loading'
          ? t('Asking this computer what it needs.')
          : unavailable
            ? t('The setup service did not answer. If this keeps happening, restart the computer.')
            : t('There is nothing to set up on this computer.')
      );
      $.noticeAction.setShowing(st.phase !== 'loading');
      $.noticeAction.setContent(unavailable ? t('Try again') : t('Close'));
      return;
    }

    this.showOnly(st.page);

    const f = st.form;
    const live = st.mode === 'live';
    $.wizard.set('finishLabel', live ? t('Erase disk and install') : t('Create account'));
    $.wizard.set('finishVariant', live ? 'warning' : 'normal');
    const label = (list: SetupChoice[], id: string) => list.find((c) => c.id === id)?.name ?? id;
    switch (st.page) {
      case 'welcome':
        $.welcome.set('info', { mode: st.mode, version: st.version });
        break;
      case 'language':
        $.language.set('info', {
          listTitle: 'LANGUAGES',
          items: st.languages.map((l) => ({ id: l.id, title: l.name })),
          selectedId: f.language,
          loading: st.languages.length === 0 && st.listsError === '',
          error: st.listsError,
          emptyText: t('No languages are installed.'),
          rowAttr: 'data-setup-language',
        } satisfies ChoiceInfo);
        break;
      case 'keyboard': {
        const q = st.keyboardSearch.toLowerCase();
        const shown = q === '' ? st.keyboards : st.keyboards.filter((k) => `${k.name} ${k.id}`.toLowerCase().includes(q));
        $.keyboard.set('info', {
          listTitle: 'LAYOUTS',
          items: shown.map((k) => ({ id: k.id, title: k.name, subtitle: k.id })),
          selectedId: f.keyboard,
          searchable: true,
          searchValue: st.keyboardSearch,
          searchPlaceholder: t('Search layouts'),
          loading: st.keyboards.length === 0 && st.listsError === '',
          error: st.listsError,
          emptyText: q === '' ? t('No keyboard layouts are installed.') : t('No layout matches that.'),
          test: true,
          rowAttr: 'data-setup-keyboard',
        } satisfies ChoiceInfo);
        break;
      }
      case 'disk':
        $.disk.set('info', {
          listTitle: 'DISKS',
          problem: st.tried === 'disk' && !f.diskId ? t('Choose a disk to continue.') : '',
          items: st.disks.map((d) => ({
            id: d.id,
            title: diskName(d),
            subtitle: diskDetail(d, st.disks),
            disabled: !diskUsable(d),
            note: diskWhyNot(d) ?? undefined,
          })),
          selectedId: f.diskId,
          loading: st.disksLoading,
          error: st.disksError,
          emptyText: t('No disks were found. Is the computer\'s drive connected?'),
          rowAttr: 'data-setup-disk',
        } satisfies ChoiceInfo);
        break;
      case 'encryption':
        $.encryption.set('info', {
          encrypt: f.encrypt,
          passphrase: f.passphrase,
          passphrase2: f.passphrase2,
          problem: encryptionProblem(f),
          tried: st.tried === 'encryption',
        });
        break;
      case 'account':
        $.account.set('info', {
          mode: st.mode === 'first-boot' ? 'first-boot' : 'live',
          fullName: f.fullName,
          userName: f.userName,
          password: f.password,
          password2: f.password2,
          problem: accountProblem(f),
          touched: st.touchedAccount,
          userNameInvalid: f.userName !== '' && userNameProblem(f.userName) !== null,
        });
        break;
      case 'timezone': {
        const ids = filterZones(st.zones, st.zoneSearch);
        const items = ids.map((id) => ({ id, title: zoneCity(id), subtitle: zoneRegion(id) }));
        $.timezone.set('info', {
          listTitle: t('TIME ZONES'),
          problem: st.tried === 'timezone' && !f.timezone ? t('Choose a time zone to continue.') : '',
          items,
          selectedId: f.timezone,
          searchable: true,
          searchValue: st.zoneSearch,
          searchPlaceholder: t('Search cities and regions'),
          loading: st.zones.length === 0 && st.listsError === '',
          emptyText: st.zoneSearch === '' ? t('No time zones are installed.') : t('No place matches that.'),
          rowAttr: 'data-setup-timezone',
        } satisfies ChoiceInfo);
        break;
      }
      case 'summary': {
        const disk = st.disks.find((d) => d.id === f.diskId);
        $.summary.set('info', {
          mode: live ? 'live' : 'first-boot',
          diskName: disk ? diskName(disk) : '',
          diskDetail: disk ? diskDetail(disk, st.disks) : '',
          model: disk?.model ?? '',
          encrypted: f.encrypt,
          account: f.fullName.trim(),
          accountSub: `@${f.userName}`,
          language: label(st.languages, f.language),
          keyboard: label(st.keyboards, f.keyboard),
          timezone: f.timezone,
          confirm: f.confirm,
          canGo: live ? confirmMatches(f.confirm, disk) : true,
          busy: st.starting,
          error: st.summaryError,
          confirmMissed: st.tried === 'summary',
        });
        break;
      }
      case 'progress':
        $.progress.set('info', {
          steps: live ? stepsFor(f.encrypt, SETUP_STEPS) : ['account'],
          step: st.step,
          progress: st.progress,
          error: st.failure,
          accountOnly: !live,
        });
        break;
      case 'done':
        $.done.set('info', {
          mode: live ? 'live' : 'first-boot',
          restarting: st.restarting,
          error: st.restartError,
        });
        break;
    }
  },
} satisfies CodeBehind);
