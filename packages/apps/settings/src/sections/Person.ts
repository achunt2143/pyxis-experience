import { view } from '@pyxis/app-sdk/duyo';
import { deleteAccount, switchUser, t, type Account } from '@pyxis/app-sdk';
import '../parts/Fact';
import { present } from '../parts/present';
import { accentOf, avatarStyle, errorMessage, initialOf } from '../usersModel';
import spec from './Person.view.json';
import type { CodeBehind } from './Person.view.gen';

/**
 * Someone else on this device: switching to them, and removing them, which the app asks
 * about first (`onAsk`). The first account is the machine's own and can't be removed.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.draw();
  },
  personChanged() {
    this.draw();
  },
  currentChanged() {
    this.draw();
  },
  busyChanged() {
    this.draw();
  },
  statusChanged() {
    this.draw();
  },
  errorChanged() {
    this.draw();
  },

  async act(run: () => Promise<string>, failed: (reason: string) => string) {
    if (this.busy) return;
    this.setBusy(true);
    this.setError('');
    this.setStatus('');
    try {
      const done = await run();
      if (this.destroyed) return;
      this.setStatus(done);
      this.doChanged();
    } catch (err) {
      if (!this.destroyed) this.setError(failed(errorMessage(err)));
    } finally {
      if (!this.destroyed) this.setBusy(false);
    }
  },
  switchTo() {
    const { user } = this.person as Account;
    void this.act(
      async () => {
        if (!(await switchUser(user))) throw new Error(t('the session service refused'));
        return t('Switching to {user}…', { user });
      },
      (reason: string) => t('Could not switch user: {reason}', { reason })
    );
    return true;
  },
  askRemove() {
    const { user, display_name } = this.person as Account;
    const name = display_name || user;
    this.doAsk({
      what: {
        title: t('Remove {name}?', { name }),
        confirm: t('Remove'),
        body: t('{name} can no longer sign in on this device.', { name }),
        run: () =>
          void this.act(
            async () => {
              await deleteAccount(user);
              return t('Removed {user}.', { user });
            },
            (reason: string) => t('Could not remove {user}: {reason}', { user, reason })
          ),
      },
    });
    return true;
  },

  draw() {
    const person = this.person as Account | null;
    if (!person) return;
    const { avatar, login, secret, switchWrap, switchWrapButton, removeWrap, removeWrapButton, statusLine, errorLine } = this.$;
    avatar.setStyle(avatarStyle(accentOf(person.accent)));
    avatar.setInitials(initialOf(person.display_name || person.user));
    login.setText(person.user);
    secret.setText(person.has_password ? t('Set') : t('None'));
    present(switchWrap, !this.current, { 'data-account-switch': person.user });
    present(removeWrap, !this.current && person.uid !== 1000 && person.user !== 'geckouser', { 'data-account-delete': person.user });
    switchWrapButton.setDisabled(this.busy);
    removeWrapButton.setDisabled(this.busy);
    statusLine.setContent(this.status);
    present(statusLine, this.status !== '', { role: 'status', 'data-accounts-status': true });
    errorLine.setContent(this.error);
    present(errorLine, this.error !== '', { role: 'alert', 'data-accounts-error': true });
  },
} satisfies CodeBehind);
