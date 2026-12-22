import { initials, monogramFill } from '@pyxis/app-sdk/marks';
import { type Component, type ComponentEvent } from '@duyojs/duyo';
import { formatLocalDate, parseLocalDate, t } from '@pyxis/app-sdk';
import { focusPanelInput, onDestroy, view } from '@pyxis/app-sdk/duyo';
import spec from './ContactDetail.view.json';
import { contactName, exportVCard, type Contact } from './model';
import type { MenuAction } from '@pyxis/app-sdk/duyo/panes';
import type { CodeBehind } from './ContactDetail.view.gen';

const FEEDBACK_MS = 2000;

/** The patch key for each text field's component name (`emailField` -> `email`). */
const fieldKey = (name: string) => name.replace(/Field$/, '');

/**
 * The open contact, under its Header: every field, always ready to change. The app pushes
 * `contact` and `saveState`; the pane raises onEdit {patch}, onAskDelete and onRetrySave.
 * Copying and the vCard are its own business.
 */
export default view(spec, {
  create() {
    this.inherited();
    this._copyToken = 0;
    this._feedbackTimer = null as ReturnType<typeof setTimeout> | null;
    onDestroy(this, () => {
      if (this._feedbackTimer) clearTimeout(this._feedbackTimer);
    });
    this.saveStateChanged();
    this.contactChanged();
  },

  /** A new contact starts at its name. */
  focusName() {
    focusPanelInput(this.$.nameField, true);
  },
  resetScroll() {
    const host = document.querySelector(`[data-duyo-id="${this.$.scroll.id}"]`);
    if (host) host.scrollTop = 0;
  },
  retry() {
    this.doRetrySave();
    return true;
  },
  /** Any of the text fields: the component's name says which one. */
  fieldInput(sender: Component, event: ComponentEvent) {
    this.doEdit({ patch: { [fieldKey(sender.name ?? '')]: String(event['value'] ?? '') } });
    return true;
  },
  notesInput(_sender, event) {
    this.doEdit({ patch: { notes: String(event['value'] ?? '') } });
    return true;
  },
  categoryInput(_sender, event) {
    this.doEdit({ patch: { category: String(event['value']) } });
    return true;
  },
  // The picker hands back local midnight; toISOString() would be the day before west of UTC.
  birthdayInput(_sender, event) {
    const day = formatLocalDate(event['value'] as Date);
    if (day) this.doEdit({ patch: { birthday: day } });
    return true;
  },
  clearBirthday() {
    this.doEdit({ patch: { birthday: '' } });
    return true;
  },
  starInput(_sender, event) {
    this.doEdit({ patch: { starred: !!event['value'] } });
    return true;
  },
  sendMail() {
    return this.follow('mailto:', (this.contact as Contact | null)?.email);
  },
  makeCall() {
    return this.follow('tel:', (this.contact as Contact | null)?.phone);
  },
  /** Whatever handles that kind of address takes it from here. */
  follow(scheme: 'mailto:' | 'tel:', to: string | undefined) {
    if (!to) return true;
    const link = document.createElement('a');
    link.href = scheme + to;
    link.click();
    return true;
  },

  // The Contact menu.
  openMenu() {
    const c = this.contact as Contact | null;
    if (!c) return true;
    this.$.menu.setItems([
      ...(c.email ? [{ action: 'email', label: t('Copy Email') }] : []),
      ...(c.phone ? [{ action: 'phone', label: t('Copy Phone') }] : []),
      { action: 'export', label: t('Export vCard') },
      { action: 'delete', label: t('Delete Contact…'), type: 'warning' },
    ] satisfies MenuAction[]);
    this.$.menu.show();
    return true;
  },
  menuAction(_sender, event) {
    const c = this.contact as Contact | null;
    if (!c) return true;
    if (event['action'] === 'export') exportVCard(c);
    else if (event['action'] === 'delete') this.doAskDelete();
    else if (event['action'] === 'email') void this.copy(c.email, t('Email copied'));
    else void this.copy(c.phone, t('Phone number copied'));
    return true;
  },
  async copy(text: string, done: string) {
    const token = ++(this._copyToken as number);
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      // No clipboard, or it said no.
    }
    if (this.destroyed || token !== this._copyToken) return;
    this.say(ok ? done : t('Could not copy'));
  },
  /** A word in the foot, for as long as it takes to read it. */
  say(words: string) {
    if (this._feedbackTimer) clearTimeout(this._feedbackTimer);
    this._feedbackTimer = null;
    this.setFeedback(words);
    if (!words) return;
    this._feedbackTimer = setTimeout(() => {
      this._feedbackTimer = null;
      if (!this.destroyed) this.setFeedback('');
    }, FEEDBACK_MS);
  },

  contactChanged() {
    const c = this.contact as Contact | null;
    const d = this.$;
    if (this._lastId !== c?.id) {
      this._lastId = c?.id;
      (this._copyToken as number)++;
      this.say('');
      this.resetScroll();
    }
    if (!c) return;
    d.avatar.setStyle(`background:${monogramFill(contactName(c))}`);
    d.avatar.setInitials(initials(c.name));
    d.nameField.setValue(c.name);
    d.emailField.setValue(c.email);
    d.phoneField.setValue(c.phone);
    d.companyField.setValue(c.company || '');
    d.jobTitleField.setValue(c.jobTitle || '');
    d.addressField.setValue(c.address || '');
    d.category.setValue(c.category || 'Personal');
    d.starred.setValue(!!c.starred);
    // A Date, not the string: the picker reads a 'YYYY-MM-DD' string as UTC midnight.
    d.birthday.setValue(parseLocalDate(c.birthday || '') ?? '');
    d.clearBirthday.setShowing(!!c.birthday);
    d.notes.setValue(c.notes);
    d.mail.setShowing(!!c.email);
    d.call.setShowing(!!c.phone);
  },
  saveStateChanged() {
    this.$.save.setState(this.saveState);
    this.$.alert.setFailed(this.saveState === 'error');
  },
  feedbackChanged() {
    this.$.save.setNote(this.feedback);
  },
} satisfies CodeBehind);
