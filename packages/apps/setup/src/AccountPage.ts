import { view, type Component } from '@duyojs/duyo';
import spec from './AccountPage.view.json';
import type { CodeBehind } from './AccountPage.view.gen';
import './Field';

export interface AccountInfo {
  mode: 'live' | 'first-boot';
  fullName: string;
  userName: string;
  password: string;
  password2: string;
  /** What is wrong with the form so far, or null. */
  problem: string | null;
  /** The user has started on it, so the problem is worth showing. */
  touched: boolean;
  userNameInvalid: boolean;
}

/** Account: name, user name (follows the name until edited), password twice. Raises onText {field, value}. */
export default view(spec, {
  create() {
    this.inherited();
    this.infoChanged();
  },
  relay(_sender: Component, event) {
    this.doText({ field: event['field'], value: event['value'] });
    return true;
  },
  infoChanged() {
    const info = this.info as Partial<AccountInfo>;
    const $ = this.$;
    $.lead.setContent(
      info.mode === 'first-boot'
        ? 'This is the account you will sign in with on this computer.'
        : 'This is the account you will sign in with on the installed system.'
    );
    $.fullName.setText(info.fullName ?? '');
    $.userName.setText(info.userName ?? '');
    $.userName.setInvalid(Boolean(info.userNameInvalid));
    $.password.setText(info.password ?? '');
    $.password2.setText(info.password2 ?? '');
    const problem = info.problem ?? '';
    $.problem.setContent(problem);
    $.problem.setShowing(Boolean(info.touched) && problem !== '');
  },
} satisfies CodeBehind);
