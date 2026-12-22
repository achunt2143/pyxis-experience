import { initials, monogramFill } from '@pyxis/app-sdk/marks';
import { type Component, type ComponentEvent } from '@duyojs/duyo';
import { formatLocalDate, parseLocalDate, t } from '@pyxis/app-sdk';
import { focusPanelInput, onDestroy, view } from '@pyxis/app-sdk/duyo';
import spec from './ContactDetail.view.json';
import { exportVCard, type Contact } from './model';
import type { CodeBehind } from './ContactDetail.view.gen';

const COPIED_MS = 2000;

/** The patch key for each text field's component name (`emailField` -> `email`). */
const fieldKey = (name: string) => name.replace(/Field$/, '');

/**
 * The contact card and editor. The app pushes `contact` (or null), `loaded` and
 * `saveStatus`; edits go out as onEdit {patch}, plus onAddContact (the empty state's
 * button), onAskDelete (the app owns the dialog) and onBack (the narrow layout's way back). Copy feedback and vCard export are
 * the panel's own business.
 */
export default view(spec, {
  create() {
    this.inherited();
    this._copyToken = 0;
    this._copiedTimer = null as ReturnType<typeof setTimeout> | null;
    onDestroy(this, () => {
      if (this._copiedTimer) clearTimeout(this._copiedTimer);
    });
    this.saveStatusChanged();
    this.loadedChanged();
    this.contactChanged();
    this.copiedChanged();
  },

  add() {
    this.doAddContact();
    return true;
  },
  toggleEdit() {
    this.setEditing(!this.editing);
    return true;
  },
  editingChanged() {
    const editing = !!this.editing;
    this.$.editor.setShowing(editing);
    this.$.reader.setShowing(!editing);
    this.$.editButton.setContent(editing ? t('Done') : t('Edit'));
    this.$.editButton.setVariant(editing ? 'blue' : 'normal');
    if (editing) requestAnimationFrame(() => {
      if (!this.destroyed && this.editing) focusPanelInput(this.$.nameField, true);
    });
    else this.resetScroll();
  },
  resetScroll() {
    const host = document.querySelector(`[data-duyo-id="${this.$.scroll.id}"]`);
    if (host) host.scrollTop = 0;
  },
  askDelete() {
    this.doAskDelete();
    return true;
  },
  back() {
    this.setEditing(false);
    this.doBack();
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
  toggleStar() {
    const c = this.contact as Contact | null;
    if (c) this.doEdit({ patch: { starred: !c.starred } });
    return true;
  },
  exportOne() {
    const c = this.contact as Contact | null;
    if (c) exportVCard(c);
    return true;
  },
  copyEmail() {
    return this.copy('email');
  },
  copyPhone() {
    return this.copy('phone');
  },
  copyAddress() {
    return this.copy('address');
  },
  copy(field: 'email' | 'phone' | 'address') {
    const text = (this.contact as Contact | null)?.[field];
    if (!text) return true;
    const token = ++this._copyToken;
    const report = (ok: boolean) => {
      if (this.destroyed || token !== this._copyToken) return;
      this.setCopied(ok ? field : 'failed-' + field);
      if (this._copiedTimer) clearTimeout(this._copiedTimer);
      this._copiedTimer = setTimeout(() => {
        this._copiedTimer = null;
        if (!this.destroyed) this.setCopied('');
      }, COPIED_MS);
    };
    if (!navigator.clipboard?.writeText) report(false);
    else void navigator.clipboard.writeText(text).then(() => report(true), () => report(false));
    return true;
  },

  contactChanged() {
    const c = this.contact as Contact | null;
    const d = this.$;
    if (this._lastId !== c?.id) {
      this._lastId = c?.id;
      this._copyToken++;
      this.setCopied('');
      this.setEditing(false);
      this.resetScroll();
    }
    d.headerActions.setShowing(!!c);
    d.pane.setShowing(!!c);
    d.empty.setShowing(!c);
    if (!c) return;
    d.avatar.setStyle(
      `background:${monogramFill(c.name)};width:var(--portrait);height:var(--portrait);font-size:calc(var(--portrait) * .4)`,
    );
    d.avatar.setInitials(initials(c.name));
    d.displayName.setContent(c.name || t('Unnamed'));
    d.nameField.setValue(c.name);
    d.badge.setContent(c.category || t('Personal'));
    d.subtitle.setContent((c.jobTitle ? `${c.jobTitle} ` : '') + (c.company ? `@ ${c.company}` : ''));
    d.starWrap.setAttributes({ title: c.starred ? t('Unstar') : t('Star') });
    d.starButton.setContent(c.starred ? t('Unstar') : t('Star'));
    d.starButton.setVariant(c.starred ? 'blue' : 'normal');

    const birthday = parseLocalDate(c.birthday || '');
    d.emailRow.setShowing(!!c.email);
    d.emailText.setContent(c.email);
    d.phoneRow.setShowing(!!c.phone);
    d.phoneText.setContent(c.phone);
    d.addressRow.setShowing(!!c.address);
    d.addressText.setContent(c.address || '');
    d.birthdayRow.setShowing(!!birthday);
    d.birthdayText.setContent(birthday?.toLocaleDateString(undefined, { dateStyle: 'long' }) ?? '');
    d.notesRow.setShowing(!!c.notes);
    d.notesText.setContent(c.notes);
    d.mail.setShowing(!!c.email);
    d.mail.set('href', c.email ? `mailto:${c.email}` : '');
    d.call.setShowing(!!c.phone);
    d.call.set('href', c.phone ? `tel:${c.phone}` : '');
    d.copyEmail.setShowing(!!c.email);
    d.copyPhone.setShowing(!!c.phone);

    d.emailField.setValue(c.email);
    d.phoneField.setValue(c.phone);
    d.companyField.setValue(c.company || '');
    d.jobTitleField.setValue(c.jobTitle || '');
    d.addressField.setValue(c.address || '');
    d.category.setValue(c.category || 'Personal');
    // A Date, not the string: the picker reads a 'YYYY-MM-DD' string as UTC midnight.
    d.birthday.setValue(birthday ?? '');
    d.clearBirthday.setShowing(!!c.birthday);
    d.notes.setValue(c.notes);
  },
  loadedChanged() {
    this.$.emptyText.setContent(this.loaded ? t('No contact selected') : t('Loading…'));
  },
  saveStatusChanged() {
    this.$.saving.setShowing(this.saveStatus === 'saving');
    // Never "Saved" after a failed save: the app shows the error and a Retry.
    this.$.saved.setShowing(this.saveStatus === 'saved');
  },
  copiedChanged() {
    const d = this.$;
    for (const [field, label, text] of [
      ['email', d.copyEmailLabel, 'Email'],
      ['phone', d.copyPhoneLabel, 'Phone'],
      ['address', d.copyAddress, 'Address'],
    ] as const) {
      const copied = this.copied === field;
      const failed = this.copied === 'failed-' + field;
      label.setContent(failed ? t('Copy failed') : copied ? t('Copied {text}', { text }) : t('Copy {text}', { text }));
    }
  },
} satisfies CodeBehind);
