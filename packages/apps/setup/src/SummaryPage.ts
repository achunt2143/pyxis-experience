import { view, type Component } from '@duyojs/duyo';
import spec from './SummaryPage.view.json';
import type { CodeBehind } from './SummaryPage.view.gen';
import './Fact';
import './Field';

export interface SummaryInfo {
  mode: 'live' | 'first-boot';
  /** Vendor and model, and size under it; live only. */
  diskName: string;
  diskDetail: string;
  /** The model the user must type; live only. */
  model: string;
  encrypted: boolean;
  account: string;
  accountSub: string;
  language: string;
  keyboard: string;
  timezone: string;
  confirm: string;
  /** The typed text equals the model (always true at first boot). */
  canGo: boolean;
  busy: boolean;
  error: string;
  /** Finish was pressed without the model typed: mark the field. */
  confirmMissed?: boolean;
}

/**
 * The Wizard's last step, Review. Live: names the disk, says everything on it will be erased,
 * and asks for the disk's model typed back; the Wizard's Finish starts the install only then.
 * First boot: no disk, and Finish creates the account. Raises onConfirmText {value}.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.infoChanged();
  },
  typedConfirm(_sender: Component, event) {
    this.doConfirmText({ value: String(event['value'] ?? '') });
    return true;
  },
  infoChanged() {
    const info = this.info as Partial<SummaryInfo>;
    const live = info.mode !== 'first-boot';
    const $ = this.$;
    $.disk.setShowing(live);
    $.enc.setShowing(live);
    $.disk.setText(info.diskName ?? '');
    $.disk.setSub(info.diskDetail ?? '');
    $.enc.setText(info.encrypted ? 'On (passphrase at every start)' : 'Off');
    $.who.setText(info.account ?? '');
    $.who.setSub(info.accountSub ?? '');
    $.language.setText(info.language ?? '');
    $.keyboard.setText(info.keyboard ?? '');
    $.zone.setText(info.timezone ?? '');
    $.erase.setShowing(live);
    $.firstBootNote.setShowing(!live);
    $.eraseText.setContent(
      `Everything on ${info.diskName ?? 'the disk'} (${info.diskDetail ?? ''}) will be erased.`
    );
    $.confirm.setLabel(`Type “${info.model ?? ''}” to confirm`);
    $.confirm.setText(info.confirm ?? '');
    $.confirm.setPrompt(info.model ?? '');
    $.confirm.setInvalid(Boolean(info.confirmMissed) && !info.canGo);
    $.confirm.setHint(info.confirmMissed && !info.canGo ? 'Doesn’t match yet.' : '');
    const error = info.error ?? '';
    $.errorRow.setShowing(error !== '');
    $.errorRow.setAttributes(error !== '' ? { role: 'alert', 'data-setup-error': true } : {});
    $.errorText.setContent(error);
    $.busy.setShowing(Boolean(info.busy));
  },
} satisfies CodeBehind);
