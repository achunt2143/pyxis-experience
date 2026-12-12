import { view, type Component } from '@duyojs/duyo';
import spec from './SummaryPage.view.json';
import type { CodeBehind } from './SummaryPage.view.gen';
import './Fact';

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
}

/**
 * The last page before the work starts. Live: names the disk, says everything on it will be
 * erased, and enables Install only once the user has typed the disk's model. First boot:
 * no disk, and the button creates the account. Raises onConfirmText {value} and onGo.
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
  goTap() {
    const info = this.info as Partial<SummaryInfo>;
    if (info.canGo && !info.busy) this.doGo();
    return true;
  },
  infoChanged() {
    const info = this.info as Partial<SummaryInfo>;
    const live = info.mode !== 'first-boot';
    const $ = this.$;
    $.lead.setContent(
      live
        ? 'Check these choices. Nothing has been written yet.'
        : 'Check these choices. Your account is made when you continue, and the computer restarts.'
    );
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
    $.eraseText.setContent(
      `Everything on ${info.diskName ?? 'the disk'} (${info.diskDetail ?? ''}) will be erased. This cannot be undone.`
    );
    $.confirmLabel.setContent(`To continue, type the disk's model exactly: ${info.model ?? ''}`);
    if ($.confirm.value !== (info.confirm ?? '')) $.confirm.setValue(info.confirm ?? '');
    $.confirm.setPlaceholder(info.model ?? '');
    $.confirm.setDisabled(Boolean(info.busy));
    const error = info.error ?? '';
    $.errorRow.setShowing(error !== '');
    $.errorRow.setAttributes(error !== '' ? { role: 'alert', 'data-setup-error': true } : {});
    $.errorText.setContent(error);
    const canGo = Boolean(info.canGo) && !info.busy;
    $.go.setDisabled(!canGo);
    $.go.setAttributes({ 'data-setup-install': true, 'aria-disabled': !canGo });
    $.goLabel.setContent(live ? 'Install Pyxis' : 'Create account and restart');
    $.busy.setShowing(Boolean(info.busy));
  },
} satisfies CodeBehind);
