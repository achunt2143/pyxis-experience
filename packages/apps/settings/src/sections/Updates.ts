import { type Component } from '@duyojs/duyo';
import {
  checkForUpdate,
  downloadUpdate,
  getUpdateHistory,
  getUpdateState,
  isUpdateChannel,
  onUpdateAvailable,
  onUpdateProgress,
  onUpdateReady,
  onUpdateRolledBack,
  setUpdateChannel,
  updateErrorText,
  type UpdateHistoryEntry,
  type UpdateProgressEvent,
  type UpdateState,
  t,
} from '@pyxis/app-sdk';
import { onDestroy, view } from '@pyxis/app-sdk/duyo';
import type { FactItem } from '../parts/Fact';
import { present } from '../parts/present';
import {
  RESTART_COPY,
  channelLabel,
  headline,
  historyRows,
  pageState,
  percent,
  progressText,
  rolledBackDetail,
  rolledBackText,
  sizeText,
  whenText,
  type PendingOp,
  type UpdatePageState,
} from '../updatesModel';
import spec from './Updates.view.json';
import type { CodeBehind } from './Updates.view.gen';

/** While the service says it is checking or writing and this page didn't start it, ask again this often. */
const POLL_MS = 1500;

const HEADLINE_ICON: Record<UpdatePageState, { icon: string; color: string }> = {
  asking: { icon: 'RefreshCw', color: 'var(--mochi-text-muted)' },
  unavailable: { icon: 'TriangleAlert', color: 'var(--mochi-error)' },
  idle: { icon: 'CircleCheck', color: 'var(--mochi-primary)' },
  checking: { icon: 'RefreshCw', color: 'var(--mochi-text-muted)' },
  available: { icon: 'Download', color: 'var(--mochi-primary)' },
  downloading: { icon: 'Download', color: 'var(--mochi-primary)' },
  ready: { icon: 'CircleCheck', color: 'var(--mochi-primary)' },
  error: { icon: 'TriangleAlert', color: 'var(--mochi-error)' },
};

/** States in which a check may start. */
const CAN_CHECK: ReadonlySet<UpdatePageState> = new Set(['idle', 'available', 'error']);

/**
 * Updates: the version this device runs and the channel it follows, Check now, Download, Restart,
 * the history, and a banner when the last update went back.
 *
 * It reads `org.pyxis.update` (SDK `update.ts`) once on open and again after every call and
 * signal; `check` and `download` answer when they finish, so while one is pending this page
 * shows its phase (`op`) over the service's last state. A call the user or the device refused
 * (a dismissed root-access dialog, no answer in time) shows in the words of the refusal, and
 * nothing is shown as done that the service didn't say. Restart is the app's power dialog
 * (`onRequest {action: 'reboot'}`), with its own words.
 *
 * `data-update-state` on this kind's root is the page's state (see `UpdatePageState`);
 * `data-update-action="check|download|restart"` is on the buttons (a button that doesn't apply
 * isn't there).
 */
export default view(spec, {
  create() {
    this.inherited();
    // undefined while asking; null when the service didn't answer.
    this._info = undefined as UpdateState | null | undefined;
    this._history = null as UpdateHistoryEntry[] | null;
    this._live = null as UpdateProgressEvent | null;
    this._op = '' as PendingOp;
    this._error = '';
    this._channelBusy = false;
    this._channelError = '';
    this._seq = 0;
    this._poll = null as ReturnType<typeof setTimeout> | null;
    onDestroy(this, () => {
      if (this._poll) clearTimeout(this._poll);
    });
    const off = [
      onUpdateAvailable(() => void this.refresh()),
      onUpdateReady(() => {
        this._live = null;
        void this.refresh();
      }),
      onUpdateRolledBack(() => void this.refresh()),
      onUpdateProgress((event) => {
        if (this.destroyed) return;
        this._live = event;
        this.draw();
      }),
    ];
    onDestroy(this, () => off.forEach((f) => f()));
    this.$.checkWrap.setAttributes({ 'data-update-action': 'check' });
    this.draw();
    void this.refresh();
  },

  statusChanged() {
    this.$.statusBox.setShowing(this.status !== '');
    this.$.badge.setContent(this.status);
  },

  /** Reads the state and the history, draws, and keeps asking while something runs elsewhere. */
  async refresh() {
    const seq = ++(this._seq as number);
    const [info, history] = await Promise.all([getUpdateState(), getUpdateHistory()]);
    if (this.destroyed || seq !== this._seq) return true;
    this._info = info;
    this._history = history;
    if (info?.state !== 'downloading') this._live = null;
    this.draw();
    this.schedulePoll();
    return true;
  },

  schedulePoll() {
    if (this._poll) clearTimeout(this._poll);
    this._poll = null;
    const info = this._info as UpdateState | null | undefined;
    if (this._op !== '' || !info || (info.state !== 'checking' && info.state !== 'downloading')) return;
    this._poll = setTimeout(() => {
      if (!this.destroyed) void this.refresh();
    }, POLL_MS);
  },

  /** Ends a pending call: read what the service now says, then drop the pending phase. */
  async finishOp() {
    await this.refresh();
    if (this.destroyed) return;
    this._op = '';
    this.draw();
    this.schedulePoll();
  },

  async checkNow() {
    const state = pageState(this._info as UpdateState | null | undefined, this._op as PendingOp);
    if (!CAN_CHECK.has(state)) return true;
    this._error = '';
    this._op = 'checking';
    this.draw();
    try {
      await checkForUpdate();
    } catch (err) {
      if (this.destroyed) return true;
      this._error = updateErrorText(err);
    }
    await this.finishOp();
    return true;
  },

  async downloadNow() {
    const state = pageState(this._info as UpdateState | null | undefined, this._op as PendingOp);
    if (state !== 'available') return true;
    this._error = '';
    this._live = null;
    this._op = 'downloading';
    this.draw();
    let error = '';
    try {
      await downloadUpdate();
    } catch (err) {
      error = updateErrorText(err);
    }
    await this.refresh();
    if (this.destroyed) return true;
    // The bridge waits 150 s for an answer, and a big download takes longer: it goes on all
    // the same, and this page follows it by the signals and by asking.
    const now = (this._info as UpdateState | null | undefined)?.state;
    if (now !== 'downloading' && now !== 'ready') this._error = error;
    this._op = '';
    this.draw();
    this.schedulePoll();
    return true;
  },

  restartNow() {
    this.doRequest({ action: 'reboot', copy: RESTART_COPY });
    return true;
  },

  async pickChannel(sender: Component) {
    const channel = sender['value'];
    const info = this._info as UpdateState | null | undefined;
    if (!isUpdateChannel(channel) || !info || info.current.channel === channel || this._channelBusy) return true;
    this._channelBusy = true;
    this._error = '';
    this._channelError = '';
    this.draw();
    try {
      await setUpdateChannel(channel);
    } catch (err) {
      if (this.destroyed) return true;
      this._channelError = updateErrorText(err);
    }
    this._channelBusy = false;
    await this.refresh();
    return true;
  },

  draw() {
    const info = this._info as UpdateState | null | undefined;
    const op = this._op as PendingOp;
    const live = this._live as UpdateProgressEvent | null;
    const now = Date.now();
    const state = pageState(info, op);
    this.setAttributes({ 'data-update-state': state });

    const { rolledBack, rolledBackText: rbText, rolledBackDetail: rbDetail } = this.$;
    const rb = info?.rolledBack ?? null;
    present(rolledBack, rb !== null, { role: 'alert', 'data-update-rolled-back': true });
    if (rb) {
      rbText.setContent(rolledBackText(rb));
      rbDetail.setContent(rolledBackDetail(rb));
    }

    this.$.facts.setItems(
      info
        ? [
            fact('version', 'Version', info.current.version || 'unknown', true),
            fact('channel', 'Channel', channelLabel(info.current.channel)),
            fact('lastCheck', t('Last checked'), whenText(info.lastCheck, now)),
          ]
        : []
    );

    const { headlineIcon, headline: headlineText } = this.$;
    const look = HEADLINE_ICON[state];
    headlineIcon.setIcon(look.icon);
    headlineIcon.setColor(look.color);
    headlineText.setContent(headline(state, info));

    const downloading = state === 'downloading';
    const fraction = live ? live.progress : (info?.progress ?? 0);
    this.$.progressBox.setShowing(downloading);
    this.$.bar.setValue(percent(fraction));
    this.$.progressText.setContent(progressText(live?.phase ?? null, fraction));

    const available = info?.available ?? null;
    const showNotes = !!available?.notes && (state === 'available' || downloading || state === 'ready');
    const size = sizeText(available?.sizeBytes);
    this.$.notes.setShowing(showNotes);
    if (showNotes) {
      this.$.notes.setContent(available?.notes ?? '');
    }

    const shadowed = info?.etcShadowed ?? [];
    this.$.shadowed.setShowing(shadowed.length > 0);
    if (shadowed.length > 0) {
      const shown = shadowed.slice(0, 4).join(', ');
      const more = shadowed.length > 4 ? ` and ${shadowed.length - 4} more` : '';
      this.$.shadowed.setContent(t('Kept as they are: {shown}{more}.', { shown, more }));
    }

    const problem = (this._error as string) || (state === 'error' ? (info?.error ?? '') : '');
    present(this.$.errorLine, problem !== '', { role: 'alert', 'data-update-error': true });
    this.$.errorLine.setContent(problem);

    this.$.checkButton.setContent(state === 'checking' ? t('Checking…') : t('Check Now'));
    this.$.checkButton.setDisabled(!CAN_CHECK.has(state));
    present(this.$.downloadWrap, state === 'available', { 'data-update-action': 'download' });
    this.$.downloadButton.setContent(size ? t('Download Update ({size})', { size }) : t('Download Update'));
    present(this.$.restartWrap, state === 'ready', { 'data-update-action': 'restart' });

    const current = info?.current.channel ?? '';
    const channelsKnown = info !== undefined && info !== null;
    this.$.chStable.setChecked(current === 'stable');
    this.$.chBeta.setChecked(current === 'beta');
    this.$.chDev.setChecked(current === 'dev');
    this.$.channels.setShowing(channelsKnown);
    this.$.channelWait.setShowing(this._channelBusy as boolean);
    const channelError = this._channelError as string | undefined;
    present(this.$.channelError, !!channelError, { role: 'alert', 'data-update-channel-error': true });
    this.$.channelError.setContent(channelError ?? '');

    const rows = historyRows(this._history as UpdateHistoryEntry[] | null, now);
    this.$.historyRows.setItems(
      rows.map(
        (row): FactItem => ({
          key: row.key,
          label: row.label,
          text: row.text,
          mono: true,
          attributes: { 'data-update-history': row.result, ...(row.detail ? { title: row.detail } : {}) },
        })
      )
    );
    this.$.historyEmpty.setShowing(rows.length === 0);
    this.$.historyEmpty.setContent(this._history === null ? t('The history isn’t available.') : t('No updates yet'));
  },
} satisfies CodeBehind);

function fact(key: string, label: string, text: string, mono = false): FactItem {
  return { key, label, text, mono, attributes: { 'data-update': key } };
}
