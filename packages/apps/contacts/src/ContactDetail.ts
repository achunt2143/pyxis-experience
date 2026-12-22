import { initials, monogramFill } from '@pyxis/app-sdk/marks';
import { type Component, type ComponentEvent } from '@duyojs/duyo';
import { formatLocalDate, parseLocalDate, t } from '@pyxis/app-sdk';
import { focusPanelInput, onDestroy, view } from '@pyxis/app-sdk/duyo';
import spec from './ContactDetail.view.json';
import { contactName, exportVCard, subline, type Contact } from './model';
import type { Fact } from './Fact';
import './Fact';
import type { MenuAction } from '@pyxis/app-sdk/duyo/panes';
import type { CodeBehind } from './ContactDetail.view.gen';

const FEEDBACK_MS = 2000;

/** The patch key for each text field's component name (`emailField` -> `email`). */
const fieldKey = (name: string) => name.replace(/Field$/, '');

/**
 * The open contact: who they are, then what is known about them, to read and use. Edit turns
 * the same place into every field; the name can be typed over either way. The app pushes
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
    this.$.title.setPrompt(t('Name'));
    this.$.title.setLabel(t('Contact name'));
    this.saveStateChanged();
    this.contactChanged();
    this.editingChanged();
  },

  /** A new contact starts at its name, with its fields open. */
  startNew() {
    this.setEditing(true);
    this.$.title.focusField(true);
  },
  toggleEdit() {
    this.setEditing(!this.editing);
    this.resetScroll();
    if (this.editing) focusPanelInput(this.$.emailField);
    return true;
  },
  editingChanged() {
    const { editor, facts, editButton } = this.$;
    editor.setShowing(!!this.editing);
    facts.setShowing(!this.editing);
    editButton.setContent(this.editing ? t('Done') : t('Edit'));
    editButton.setVariant(this.editing ? 'blue' : 'normal');
    this.showFacts();
  },
  /** What is known, and only that. */
  showFacts() {
    const c = this.contact as Contact | null;
    if (!c) return;
    const birthday = parseLocalDate(c.birthday || '')?.toLocaleDateString(undefined, { dateStyle: 'long' });
    const facts: Fact[] = [
      { id: 'email', label: t('Email'), value: c.email, open: t('Email'), copy: t('Copy Email') },
      { id: 'phone', label: t('Phone'), value: c.phone, open: t('Call'), copy: t('Copy Phone') },
      { id: 'address', label: t('Address'), value: c.address || '', copy: t('Copy Address') },
      { id: 'birthday', label: t('Birthday'), value: birthday ?? '' },
      { id: 'notes', label: t('Notes'), value: c.notes },
    ];
    const known = facts.filter((fact) => fact.value);
    this.$.facts.setItems(known);
    this.$.noFacts.setShowing(!this.editing && !known.length);
  },
  factAct(_sender, event) {
    const c = this.contact as Contact | null;
    if (!c) return true;
    const id = event['id'] as Fact['id'];
    if (event['action'] === 'open') return this.follow(id === 'email' ? 'mailto:' : 'tel:', c[id]);
    void this.copy(c[id] ?? '', id === 'email' ? t('Email copied') : id === 'phone' ? t('Phone number copied') : t('Address copied'));
    return true;
  },
  resetScroll() {
    const host = document.querySelector(`[data-duyo-id="${this.$.scroll.id}"]`);
    if (host) host.scrollTop = 0;
  },
  retry() {
    this.doRetrySave();
    return true;
  },
  nameInput(_sender, event) {
    this.doEdit({ patch: { name: event['value'] } });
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
    this.$.menu.setItems([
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
    else this.doAskDelete();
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
      this.setEditing(false);
      this.resetScroll();
    }
    if (!c) return;
    d.avatar.setStyle(`background:${monogramFill(contactName(c))}`);
    d.avatar.setInitials(initials(c.name));
    d.title.setText(c.name);
    d.about.setContent(subline(c));
    d.star.setContent(c.starred ? t('Unstar') : t('Star'));
    d.star.setVariant(c.starred ? 'blue' : 'normal');
    d.emailField.setValue(c.email);
    d.phoneField.setValue(c.phone);
    d.companyField.setValue(c.company || '');
    d.jobTitleField.setValue(c.jobTitle || '');
    d.addressField.setValue(c.address || '');
    d.category.setValue(c.category || 'Personal');
    // A Date, not the string: the picker reads a 'YYYY-MM-DD' string as UTC midnight.
    d.birthday.setValue(parseLocalDate(c.birthday || '') ?? '');
    d.clearBirthday.setShowing(!!c.birthday);
    d.notes.setValue(c.notes);
    this.showFacts();
  },
  saveStateChanged() {
    this.$.save.setState(this.saveState);
    this.$.alert.setFailed(this.saveState === 'error');
  },
  feedbackChanged() {
    this.$.save.setNote(this.feedback);
  },
} satisfies CodeBehind);
