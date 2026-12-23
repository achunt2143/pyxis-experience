import type { Component, ComponentEvent } from '@duyojs/duyo';
import { view } from '@pyxis/app-sdk/duyo';
import { getSessionState, listAccounts, t, type Account } from '@pyxis/app-sdk';
import { present } from '../parts/present';
import '../parts/DrillRow';
import type { DrillItem } from '../parts/DrillRow';
import type { UserSummary } from '../usersModel';
import './UserProfile';
import './UserPassword';
import './Person';
import './AddPerson';
import './LockSettings';
import spec from './Users.view.json';
import type { CodeBehind } from './Users.view.gen';

/**
 * Users & Lock: who you are, the password, the other people on the machine, and when the
 * screen locks. This kind reads the session user (`session.getState` names the login,
 * `accounts.list` holds the rows). A row opens its pane beside the section with what it is
 * about; a change made there comes back through the app as `reload`.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.draw();
    void this.reload();
  },

  accountChanged() {
    this.draw();
  },
  accountsChanged() {
    this.draw();
  },
  accountStateChanged() {
    this.draw();
  },

  /** Reads the session user and their account row. A service that doesn't answer isn't an exception: the section says so. */
  async reload() {
    const [session, accounts] = await Promise.all([getSessionState(), listAccounts()]);
    if (this.destroyed) return true;
    const row = accounts.find((a) => a.user === session?.user) ?? (session ? undefined : accounts[0]);
    const account: UserSummary | null = row
      ? { user: row.user, display_name: row.display_name, accent: row.accent, has_password: row.has_password }
      : session
        ? { user: session.user, display_name: session.display_name, accent: session.accent, has_password: session.has_password }
        : null;
    this.setAccounts(accounts);
    this.setAccount(account);
    this.setAccountState(account ? 'ready' : 'failed');
    return true;
  },

  /** What a drill of this section is made from, or null when whoever it was about has gone. */
  drillProps(id: string, key?: string): Record<string, unknown> | null {
    if (id === 'addPerson') return { accounts: this.accounts };
    if (id !== 'person') return this.account ? { account: this.account } : null;
    const person = (this.accounts as Account[]).find((a) => a.user === key);
    return person
      ? { key, person, title: person.display_name || person.user, caption: `@${person.user}`, current: person.user === this.activeUser() }
      : null;
  },
  activeUser(): string {
    return (this.account as UserSummary | null)?.user ?? 'geckouser';
  },
  openDrill(sender: Component) {
    const drill = sender['drill'] as string;
    const props = this.drillProps(drill);
    if (props) this.doDrill({ drill, props });
    return true;
  },
  openPerson(sender: Component) {
    const props = this.drillProps('person', (sender['item'] as DrillItem).key);
    if (props) this.doDrill({ drill: 'person', props });
    return true;
  },
  setupPerson(_sender: Component, event: ComponentEvent) {
    event['component'].setOpen(this.drill === `person:${event['item'].key}`);
    return true;
  },
  drillChanged() {
    const { profile, password, add, people } = this.$;
    for (const row of [profile, password, add]) row.setOpen(row.drill === this.drill);
    people.refresh();
  },
  lockNow() {
    void this.$.lockSettings['lockNow']();
    return true;
  },
  logoutNow() {
    void this.$.lockSettings['logoutNow']();
    return true;
  },

  draw() {
    const account = this.account as UserSummary | null;
    const { unavailable, you, others, profile, password, people } = this.$;
    present(unavailable, this.accountState === 'failed', { role: 'alert', 'data-users-unavailable': true });
    you.setShowing(account !== null);
    others.setShowing(account !== null);
    if (!account) return;
    const name = account.display_name || account.user;
    profile.setLabel(name);
    profile.setCaption(t('Your name and accent'));
    profile.setPerson({ name, accent: account.accent });
    password.setCaption(account.has_password ? t('A password is set.') : t('No password is set.'));
    people.setItems(
      (this.accounts as Account[])
        .filter((a) => a.user !== account.user)
        .map((a): DrillItem => ({
          key: a.user,
          label: a.display_name || a.user,
          caption: `@${a.user} · ${a.has_password ? t('Password set') : t('No password')}`,
          person: { name: a.display_name || a.user, accent: a.accent },
          hooks: { 'data-account-row': a.user },
        }))
    );
  },
} satisfies CodeBehind);
