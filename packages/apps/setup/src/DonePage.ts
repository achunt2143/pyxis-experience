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
    // Only what the user must do that the button can't say: take the medium out.
    $.lead.setContent(live ? 'Remove the USB stick or disc first.' : '');
    $.lead.setShowing(live);
    $.restart.setDisabled(Boolean(info.restarting));
    $.restartLabel.setContent(info.restarting ? 'Restarting…' : 'Restart now');
    const error = info.error ?? '';
    $.errorRow.setShowing(error !== '');
    $.errorRow.setAttributes(error !== '' ? { role: 'alert', 'data-setup-error': true } : {});
    $.errorText.setContent(error);
  },
} satisfies CodeBehind);
