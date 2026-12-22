
import { t } from '@pyxis/app-sdk';
import { onDestroy, view } from '@pyxis/app-sdk/duyo';
import spec from './NoteEditor.view.json';
import { bodyStats, exportNote, formatRelativeDate, type Note } from './model';
import type { CodeBehind } from './NoteEditor.view.gen';

const COPIED_MS = 2000;

/**
 * The editor panel. The app pushes the selected `note` (or null), `loaded` and `saveStatus`
 * in; the panel raises onEdit {patch}, onAskDelete, and onBack out. Copy and export are the
 * panel's own business; the app owns the delete dialog.
 */
export default view(spec, {
  create() {
    this.inherited();
    this._copiedTimer = null as ReturnType<typeof setTimeout> | null;
    this._copyToken = 0;
    this._lastNoteId = null as string | null;
    onDestroy(this, () => {
      if (this._copiedTimer) clearTimeout(this._copiedTimer);
    });
    this.loadedChanged();
    this.saveStatusChanged();
    this.copyErrorChanged();
    this.noteChanged();
  },

  back() {
    this.doBack();
    return true;
  },

  // Events from the controls, re-raised as edits.
  titleInput(_sender, event) {
    this.doEdit({ patch: { title: String(event['value'] ?? '') } });
    return true;
  },
  bodyInput(_sender, event) {
    this.doEdit({ patch: { body: String(event['value'] ?? '') } });
    return true;
  },
  categoryPicked(_sender, event) {
    this.doEdit({ patch: { category: String(event['value']) } });
    return true;
  },
  togglePin() {
    const note = this.note as Note | null;
    if (note) this.doEdit({ patch: { pinned: !note.pinned } });
    return true;
  },

  copy() {
    const note = this.note as Note | null;
    if (!note) return true;
    const token = ++(this._copyToken as number);
    this.setCopyError('');
    const write = navigator.clipboard?.writeText;
    if (typeof write !== 'function') {
      this.setCopied(false);
      this.setCopyError(t('Could not copy'));
      return true;
    }
    void Promise.resolve(write.call(navigator.clipboard, note.title ? `${note.title}\n\n${note.body}` : note.body)).then(
      () => {
        if (this.destroyed || token !== this._copyToken) return;
        this.setCopyError('');
        this.setCopied(true);
        if (this._copiedTimer) clearTimeout(this._copiedTimer);
        this._copiedTimer = setTimeout(() => {
          this._copiedTimer = null;
          if (!this.destroyed) this.setCopied(false);
        }, COPIED_MS);
      },
      () => {
        if (this.destroyed || token !== this._copyToken) return;
        this.setCopied(false);
        this.setCopyError(t('Could not copy'));
        if (this._copiedTimer) clearTimeout(this._copiedTimer);
        this._copiedTimer = setTimeout(() => {
          this._copiedTimer = null;
          if (!this.destroyed) this.setCopyError('');
        }, COPIED_MS);
      }
    );
    return true;
  },
  exportIt() {
    const note = this.note as Note | null;
    if (note) exportNote(note);
    return true;
  },
  askDelete() {
    this.doAskDelete();
    return true;
  },

  // Published properties pushed in by the app.
  noteChanged() {
    const note = this.note as Note | null;
    const nextId = note?.id ?? null;
    if (nextId !== this._lastNoteId) {
      this._lastNoteId = nextId;
      (this._copyToken as number)++;
      if (this._copiedTimer) {
        clearTimeout(this._copiedTimer);
        this._copiedTimer = null;
      }
      this.setCopied(false);
      this.setCopyError('');
    }
    const { headerActions, pane, empty, title, category, body, pinWrap, pinButton, edited, stats } = this.$;
    headerActions.setShowing(!!note);
    pane.setShowing(!!note);
    empty.setShowing(!note);
    if (note) {
      title.setValue(note.title);
      title.setPlaceholder(t('Add a title'));
      this.$.header.setContent(new Date(note.updatedAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }));
      category.setValue(note.category || 'General');
      body.setValue(note.body);
      const pinLabel = note.pinned ? 'Unpin' : 'Pin';
      pinWrap.setAttributes({ title: pinLabel });
      pinButton.setAttributes({ 'aria-label': pinLabel });
      pinButton.setContent(pinLabel);
      pinButton.setVariant(note.pinned ? 'blue' : 'normal');
      edited.setContent(t('Last edited {date}', { date: formatRelativeDate(note.updatedAt) }));
      stats.setContent(bodyStats(note.body));
    }
  },
  loadedChanged() {
    this.$.emptyText.setContent(this.loaded ? t('No note selected') : '');
  },
  saveStatusChanged() {
    this.$.saving.setShowing(this.saveStatus === 'saving');
    this.$.saved.setShowing(this.saveStatus === 'saved');
    this.$.saveErrorFooter.setShowing(this.saveStatus === 'error');
  },
  copiedChanged() {
    const label = this.copied ? 'Copied' : 'Copy';
    this.$.copyButton.setContent(label);
    this.$.copyButton.setAttributes({ 'aria-label': label });
    this.$.copyButton.setVariant(this.copied ? 'affirmative' : 'normal');
  },
  copyErrorChanged() {
    const msg = String(this.copyError ?? '');
    this.$.copyErrorBar.setAttributes(msg !== '' ? { role: 'alert' } : {});
    this.$.copyErrorBar.setContent(msg);
    this.$.copyErrorBar.setShowing(msg !== '');
  },
} satisfies CodeBehind);
