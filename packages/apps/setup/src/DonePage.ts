import { view } from '@duyojs/duyo';
import spec from './DonePage.view.json';
import type { CodeBehind } from './DonePage.view.gen';

export interface DoneInfo {
  mode: 'live' | 'first-boot';
  restarting: boolean;
  /** The restart request was refused. */
  error: string;
}

/** The end: Restart (`power.reboot`). Raises onRestart. */
export default view(spec, {
  create() {
    this.inherited();
    this.infoChanged();
  },
  restartTap() {
    const info = this.info as Partial<DoneInfo>;
    if (!info.restarting) this.doRestart();
    return true;
  },
  infoChanged() {
    const info = this.info as Partial<DoneInfo>;
    const live = info.mode !== 'first-boot';
    const $ = this.$;
    $.heading.setContent(live ? 'Pyxis is installed' : 'Your account is ready');
    $.lead.setContent(
      info.restarting
        ? 'Restarting…'
        : live
          ? 'Remove the install medium, then restart to start Pyxis from the disk.'
          : 'The computer needs to restart once to sign you in.'
    );
    $.restart.setDisabled(Boolean(info.restarting));
    $.restartLabel.setContent(info.restarting ? 'Restarting…' : 'Restart now');
    const error = info.error ?? '';
    $.errorRow.setShowing(error !== '');
    $.errorRow.setAttributes(error !== '' ? { role: 'alert', 'data-setup-error': true } : {});
    $.errorText.setContent(error);
  },
} satisfies CodeBehind);
