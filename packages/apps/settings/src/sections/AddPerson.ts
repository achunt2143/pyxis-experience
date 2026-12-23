import { view } from '@pyxis/app-sdk/duyo';
import { createAccount, t, type Account } from '@pyxis/app-sdk';
import { present } from '../parts/present';
import '../parts/Field';
import { ACCENT_SWATCHES, errorMessage, validateNewUserForm } from '../usersModel';
import spec from './AddPerson.view.json';
import type { CodeBehind } from './AddPerson.view.gen';

/** A new account: a name, a username and, if they want one, a password. */
export default view(spec, {
  create() {
    this.inherited();
    this._busy = false;
    this.draw();
  },
  statusChanged() {
    this.draw();
  },
  errorChanged() {
    this.draw();
  },

  async addUser() {
    if (this._busy) return true;
    const { loginField, displayField, passwordField } = this.$;
    const user = String(loginField.text).trim();
    const displayName = String(displayField.text).trim();
    const password = String(passwordField.text);
    const problem = validateNewUserForm({ user, displayName, password });
    if (problem) {
      this.setStatus('');
      this.setError(problem);
      return true;
    }
    this._busy = true;
    this.setError('');
    this.setStatus('');
    try {
      const existing = (this.accounts as Account[]) ?? [];
      const swatch = ACCENT_SWATCHES[existing.length % ACCENT_SWATCHES.length]?.hex ?? '#0ea5e9';
      const created = await createAccount({
        user,
        display_name: displayName || user,
        accent: swatch,
        ...(password ? { password } : {}),
      });
      if (this.destroyed) return true;
      loginField.setText('');
      displayField.setText('');
      passwordField.setText('');
      this.setStatus(t('Added {name}.', { name: created.display_name || created.user }));
      this.doChanged();
    } catch (err) {
      if (!this.destroyed) {
        passwordField.setText('');
        this.setError(t('Could not add user: {reason}', { reason: errorMessage(err) }));
      }
    } finally {
      this._busy = false;
    }
    return true;
  },

  draw() {
    const { statusLine, errorLine } = this.$;
    statusLine.setContent(this.status);
    present(statusLine, this.status !== '', { role: 'status', 'data-accounts-status': true });
    errorLine.setContent(this.error);
    present(errorLine, this.error !== '', { role: 'alert', 'data-accounts-error': true });
  },
} satisfies CodeBehind);
