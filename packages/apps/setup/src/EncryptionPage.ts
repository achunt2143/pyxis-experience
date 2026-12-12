import { view, type Component } from '@duyojs/duyo';
import spec from './EncryptionPage.view.json';
import type { CodeBehind } from './EncryptionPage.view.gen';
import './Field';

export interface EncryptionInfo {
  encrypt: boolean;
  passphrase: string;
  passphrase2: string;
  /** Shown under the fields once they are being filled in. */
  problem: string | null;
}

/** Encryption: off by default; on asks for a passphrase twice. Raises onToggle {value} and onText {field, value}. */
export default view(spec, {
  create() {
    this.inherited();
    this.infoChanged();
  },
  toggled() {
    // The checkbox is two-way (`value` is its text, so read the DOM).
    const el = document.querySelector<HTMLInputElement>(`[data-duyo-id="${this.$.toggle.id}"]`);
    this.doToggle({ value: Boolean(el?.checked) });
    return true;
  },
  relay(_sender: Component, event) {
    this.doText({ field: event['field'], value: event['value'] });
    return true;
  },
  infoChanged() {
    const info = this.info as Partial<EncryptionInfo>;
    const $ = this.$;
    const on = Boolean(info.encrypt);
    const el = document.querySelector<HTMLInputElement>(`[data-duyo-id="${$.toggle.id}"]`);
    if (el && el.checked !== on) el.checked = on;
    $.fields.setShowing(on);
    $.pass.setText(info.passphrase ?? '');
    $.pass2.setText(info.passphrase2 ?? '');
    const problem = info.problem ?? '';
    $.problem.setContent(problem);
    $.problem.setShowing(on && problem !== '' && ((info.passphrase ?? '') !== '' || (info.passphrase2 ?? '') !== ''));
    $.pass.setInvalid(on && problem !== '' && (info.passphrase ?? '') !== '' && (info.passphrase ?? '').length < 8);
  },
} satisfies CodeBehind);
