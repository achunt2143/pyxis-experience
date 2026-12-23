import { type Component, type ComponentEvent } from '@duyojs/duyo';
import spec from "./SettingsApp.view.json";
import {
  AccessGlyph as Accessibility, ClockGlyph as Clock, SystemGlyph as Cpu, InfoGlyph as Info,
  AppearanceGlyph as Palette, UpdatesGlyph as RefreshCw, PersonGlyph as UserRound,
  SoundGlyph as Volume2, WifiGlyph as Wifi,
} from '@pyxis/app-sdk/glyphs';
import {
  Bell, ChevronRight, CircleCheck, Clock3, Download, Mic, MicOff, RefreshCw as Refresh, Search, ShieldAlert,
  ShieldCheck, Sunrise, TriangleAlert, VolumeX, WifiOff,
} from 'lucide-react';
import { powerCall, type PowerAction, t } from '@pyxis/app-sdk';
import { bindClock, bindVolume, nameWindow, onDestroy, registerIcons, view } from '@pyxis/app-sdk/duyo';
import { columnWidth, isNarrow, placePane } from '@pyxis/app-sdk/duyo/panes';
import { fetchSystemInfo, type SystemInfo } from './about';
import { DRILLS, SECTIONS, footerText, isSectionId, railCaption, waitingOn, type DrillId, type RailState, type SectionId, type Waiting } from './model';
import { watchRail } from './rail';
import type { RailItem } from './parts/RailRow';
import type { CodeBehind } from './SettingsApp.view.gen';
import './parts/Groupbox';
import './parts/Fact';
import './parts/RailRow';
import './parts/DrillRow';
import './sections/Appearance';
import './sections/Sound';
import './sections/Accessibility';
import './sections/Network';
import './sections/DateTime';
import './sections/Users';
import './sections/System';
import './sections/Updates';
import './sections/About';
import './sections/drills';
import './settings.css';

// Every icon the Settings views and code name (specs and the code-behinds' setIcon calls).
registerIcons({
  Accessibility, Bell, ChevronRight, CircleCheck, Clock, Clock3, Cpu, Download, Info, Mic, MicOff, Palette, Refresh, RefreshCw,
  Search, ShieldAlert, ShieldCheck, Sunrise, TriangleAlert, UserRound, Volume2, VolumeX, Wifi, WifiOff,
});

/** The stack's panes, in order: the sections are 0. */
const STAGE = 1;
const DRILL = 2;
/** Under this width a section needs the room the waiting pane would stand in. */
const WAITING_FROM = 1200;

/** A question a section asks before it acts. */
export interface Ask {
  title: string;
  confirm: string;
  body: string;
  run: () => void;
}

type PowerCopy = { title: string; confirm: string; body: string };

const POWER_COPY: Record<PowerAction, PowerCopy> = {
  shutdown: {
    title: t('Shut down Pyxis?'),
    confirm: t('Shut Down'),
    body: t('Every app closes, and anything you haven’t saved is lost.'),
  },
  reboot: {
    title: t('Restart Pyxis?'),
    confirm: t('Restart'),
    body: t('Every app closes, and anything you haven’t saved is lost.'),
  },
  sleep: { title: t('Sleep?'), confirm: t('Sleep'), body: '' },
};

const POWER_PROGRESS: Record<PowerAction, string> = {
  sleep: t('Going to sleep…'),
  reboot: t('Restarting…'),
  shutdown: t('Shutting down…'),
};

/**
 * Settings on Remochi's time line: the sections, the one that is open, and what one of its
 * rows opened in front. When something waits on the user (system access left open, no
 * network, no password) its pane stands at the right edge.
 *
 * A section and a drill are made when they open and destroyed when they close, so no
 * wallpaper preview or clock runs behind a hidden one. This kind owns which are open, what
 * the rail says, `system.getInfo`'s answer and the confirmation dialog. Every setting is
 * read inside the section that shows it, so a change made elsewhere shows live.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.setAttributes({ 'data-window-id': this.windowId });
    // undefined while asking, null when the system service didn't answer.
    this._info = undefined as SystemInfo | null | undefined;
    this._infoSeq = 0;
    this._section = null as Component | null;
    this._drill = null as Component | null;
    this._rail = {} as RailState;
    this._waiting = null as Waiting | null;
    this._run = null as (() => void) | null;
    this._statusTimer = null as ReturnType<typeof setTimeout> | null;
    this._watch = watchRail((part) => this.railSays(part));
    const fit = () => {
      this.$.stack.setPeek(columnWidth(window.innerWidth));
      this.syncWaiting();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || this.destroyed || this.drill === '') return;
      const target = e.target as HTMLElement | null;
      if (this.$.powerDialog.getOpen() || target?.closest?.('input, textarea, .mochi-dialog-overlay, .mochi-dropdown, .mochi-contextual-popup')) return;
      this.setDrill('');
    };
    window.addEventListener('resize', fit);
    document.addEventListener('keydown', onKeyDown);
    onDestroy(this, () => {
      (this._watch as { stop: () => void }).stop();
      window.removeEventListener('resize', fit);
      document.removeEventListener('keydown', onKeyDown);
      if (this._statusTimer) clearTimeout(this._statusTimer);
    });
    bindClock(this, 'clock');
    bindVolume(this, 'volumeState');

    void this.refreshSystemInfo();
    this.$.footer.setContent(footerText(undefined));
    this.openSection();
    fit();
  },

  async refreshSystemInfo() {
    const seq = ++(this._infoSeq as number);
    const info = await fetchSystemInfo();
    if (this.destroyed || seq !== this._infoSeq) return true;
    this._info = info;
    this.$.footer.setContent(footerText(info));
    this.railSays({ hostname: info?.hostname });
    if (this.section === 'about') {
      (this._section as Component | null)?.set('infoState', info === null ? 'failed' : 'ready');
      (this._section as Component | null)?.set('info', info);
    }
    return true;
  },

  // ---- The rail ----
  clockChanged() {
    this.railSays({ clock: this.clock });
  },
  volumeStateChanged() {
    this.railSays({ volume: this.volumeState });
  },
  railSays(part: RailState) {
    if (this.destroyed || !this._rail) return;
    this._rail = { ...(this._rail as RailState), ...part };
    this.drawRail();
    this.syncWaiting();
  },
  drawRail() {
    this.$.rail.setItems(
      SECTIONS.map((section): RailItem => ({
        id: section.id,
        section,
        caption: railCaption(section, this._rail as RailState),
        selected: section.id === this.section,
      }))
    );
  },
  /** The open section's row again puts its drill away. */
  pickSection(sender: Component) {
    const id = (sender['item'] as RailItem).section.id;
    if (id === this.section) this.setDrill('');
    else this.setSection(id);
    this.$.stack.setActiveIndex(STAGE);
    return true;
  },

  // ---- The section ----
  sectionChanged(_previous: unknown, value: unknown) {
    if (!isSectionId(value)) return;
    this.setDrill('');
    this.openSection();
  },
  /** Replaces the stage's section with the open one's kind. */
  openSection() {
    const def = SECTIONS.find((s) => s.id === (this.section as SectionId)) ?? SECTIONS[0];
    const { stage, stagePanel, stageHeader, stageSub, stageTitle, host } = this.$;
    stage.setAttributes({ 'data-settings-stage': def.id });
    stagePanel.setPeekLabel(def.label);
    stageHeader.setContent(def.label);
    stageSub.setContent(def.caption);
    stageTitle.setContent(def.label);
    nameWindow(def.label);

    (this._section as Component | null)?.destroy();
    const info = this._info as SystemInfo | null | undefined;
    this._section = host.createComponent(
      {
        kind: def.kind,
        classes: `px-pane st-section st-${def.id}-section`,
        ...(def.id === 'system' || def.id === 'updates' ? { status: this.powerStatus, onRequest: 'requestPower' } : {}),
        ...(def.id === 'system' ? { onAsk: 'ask' } : {}),
        ...(def.id === 'datetime' || def.id === 'users' || def.id === 'system' || def.id === 'about' ? { onDrill: 'openDrill' } : {}),
        ...(def.id === 'about' ? { onRefresh: 'refreshSystemInfo', infoState: info === undefined ? 'asking' : info === null ? 'failed' : 'ready', info } : {}),
      },
      { owner: this }
    );
    if (def.id === 'about') void this.refreshSystemInfo();
    (this._watch as { ask: () => void }).ask();
    this.drawRail();
    this.syncWaiting();
  },

  // ---- The pane a row opened ----
  openDrill(_sender: Component, event: ComponentEvent) {
    const id = event['drill'] as DrillId;
    this._props = (event['props'] ?? {}) as Record<string, unknown>;
    // The same row again puts it away; another person's row is another drill.
    const key = this._props && (this._props as { key?: string }).key;
    const same = this.drill === id && this._drillKey === key;
    if (this.drill !== '') this.setDrill('');
    if (!same) {
      this._drillKey = key;
      this.setDrill(id);
    }
    return true;
  },
  drillChanged(_previous: unknown, value: unknown) {
    const id = value as DrillId | '';
    const { stack, stage, stagePanel, drillPanel, drillStage, drillHeader, drillSub, drillTitle, drillHost } = this.$;
    (this._drill as Component | null)?.destroy();
    this._drill = null;
    const def = id === '' ? null : DRILLS[id];
    if (def) {
      const { title, caption, ...props } = (this._props ?? {}) as Record<string, unknown> & { title?: string; caption?: string };
      delete props['key'];
      const name = title ?? def.label;
      drillStage.setAttributes({ 'data-settings-drill': id });
      drillPanel.setPeekLabel(name);
      drillHeader.setContent(name);
      drillSub.setContent(caption ?? def.caption);
      drillTitle.setContent(name);
      const people = id === 'profile' || id === 'password' || id === 'person' || id === 'addPerson';
      this._drill = drillHost.createComponent(
        {
          kind: def.kind,
          classes: `px-pane st-section st-${id}-drill`,
          ...props,
          ...(people ? { onChanged: 'accountsChanged' } : {}),
          ...(id === 'person' ? { onAsk: 'ask' } : {}),
        },
        { owner: this }
      );
    }
    stage.addRemoveClass('st-narrowed', !!def);
    stagePanel.addRemoveClass('px-near', !!def);
    stagePanel.addRemoveClass('px-front', !def);
    (this._section as Component | null)?.set('drill', id === '' ? '' : `${id}${this._drillKey ? `:${this._drillKey as string}` : ''}`);
    if (!def) this._drillKey = undefined;
    placePane(stack, drillPanel, DRILL, def ? 'front' : 'gone');
    this.syncWaiting();
  },
  /** An account changed in a drill: the section reads them again and the drill gets what it reads. */
  async accountsChanged() {
    const section = this._section as Component | null;
    (this._watch as { ask: () => void }).ask();
    await section?.['reload']?.();
    if (this.destroyed || this._section !== section) return true;
    const drill = this._drill as Component | null;
    if (!drill) return true;
    const fresh = section?.['drillProps']?.(this.drill, this._drillKey) as Record<string, unknown> | null | undefined;
    if (fresh === null) this.setDrill('');
    else if (fresh) {
      if (typeof fresh['title'] === 'string') this.$.drillHeader.setContent(fresh['title']);
      for (const [name, value] of Object.entries(fresh)) if (name !== 'title' && name !== 'caption' && name !== 'key') drill.set(name, value);
    }
    return true;
  },
  /** The stack moved. Behind the section, its drill is put away. */
  panelMoved(_sender: Component, event: ComponentEvent) {
    if ((event['index'] as number) < DRILL && this.drill !== '') {
      const index = event['index'] as number;
      this.setDrill('');
      this.$.stack.setActiveIndex(index);
    }
    return true;
  },

  // ---- What waits on the user ----
  syncWaiting() {
    const { stack, waitingPanel } = this.$;
    const room = this.drill === '' && window.innerWidth >= WAITING_FROM && !isNarrow(stack);
    const waiting = room ? waitingOn(this._rail as RailState, this.section as SectionId) : null;
    this._waiting = waiting;
    if (waiting) {
      waitingPanel.setPeekLabel(waiting.name);
      waitingPanel.setHint(waiting.word);
    }
    stack.setUpcoming(waiting ? 'waitingPanel' : '');
  },
  waitingOpened() {
    const waiting = this._waiting as Waiting | null;
    if (!waiting) return true;
    this.setSection(waiting.section);
    this.$.stack.setActiveIndex(STAGE);
    if (waiting.drill) this.openDrill(this as unknown as Component, { drill: waiting.drill } as unknown as ComponentEvent);
    return true;
  },

  // ---- Asking first ----
  ask(_sender: Component, event: ComponentEvent) {
    const what = event['what'] as Ask;
    this._run = what.run;
    this.showDialog(what);
    return true;
  },
  showDialog(copy: PowerCopy) {
    const { powerDialog, powerText } = this.$;
    powerDialog.setTitle(copy.title);
    powerDialog.setConfirmText(copy.confirm);
    powerText.setContent(copy.body);
    powerText.setShowing(copy.body !== '');
    powerDialog.setOpen(true);
  },

  /** System's buttons: ask before acting. */
  requestPower(_sender: Component, event: ComponentEvent) {
    const action = event['action'] as PowerAction;
    // A section may ask in its own words (Updates: restarting into an update).
    const copy = (event['copy'] as PowerCopy | undefined) ?? POWER_COPY[action];
    this._run = null;
    this.setPendingPower(action);
    this.showDialog(copy);
    return true;
  },
  powerCancelled() {
    this._run = null;
    this.setPendingPower('');
    return true;
  },
  async powerConfirmed() {
    const run = this._run as (() => void) | null;
    this._run = null;
    if (run) {
      run();
      return true;
    }
    const action = this.pendingPower as PowerAction | '';
    this.setPendingPower('');
    if (!action) return true;
    try {
      this.setPowerStatus(POWER_PROGRESS[action]);
      await powerCall(action);
    } catch (err) {
      console.error('Power action failed:', err);
      if (this.destroyed) return true;
      this.setPowerStatus(t('Could not do that.'));
      this._statusTimer = setTimeout(() => {
        if (!this.destroyed) this.setPowerStatus('');
      }, 3000);
    }
    return true;
  },
  powerStatusChanged() {
    (this._section as Component | null)?.set('status', this.powerStatus);
  },
} satisfies CodeBehind);
