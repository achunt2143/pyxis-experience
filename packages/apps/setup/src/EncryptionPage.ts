import { view } from '@pyxis/app-sdk/duyo';
import { type Component } from '@duyojs/duyo';
import spec from './EncryptionPage.view.json';
import type { CodeBehind } from './EncryptionPage.view.gen';
import './Field';

export interface EncryptionInfo {
  encrypt: boolean;
  passphrase: string;
  passphrase2: string;
  /** Shown under the fields once they are being filled in. */
  problem: string | null;
  /** Next was pressed while it wasn't ready: show the problem even before typing. */
  tried?: boolean;
}

/** Encryption: off by default; on asks for a passphrase twice. Raises onToggle {value} and onText {field, value}. */
export default view(spec, {
  create() {
    this.inherited();
    this.infoChanged();
  },
  toggled(_sender: Component, event) {
    this.doToggle({ value: Boolean(event['value']) });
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
    if ($.toggle.value !== on) $.toggle.setValue(on);
    $.caution.setShowing(on);
    $.fields.setShowing(on);
    $.pass.setText(info.passphrase ?? '');
    $.pass2.setText(info.passphrase2 ?? '');
    const problem = info.problem ?? '';
    $.problem.setContent(problem);
    $.problem.setShowing(on && problem !== '' && (Boolean(info.tried) || (info.passphrase ?? '') !== '' || (info.passphrase2 ?? '') !== ''));
    $.pass.setInvalid(on && problem !== '' && (info.passphrase ?? '') !== '' && (info.passphrase ?? '').length < 8);
  },
} satisfies CodeBehind);
