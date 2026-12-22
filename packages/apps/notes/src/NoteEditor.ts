import { t } from '@pyxis/app-sdk';
import { onDestroy, view } from '@pyxis/app-sdk/duyo';
import spec from './NoteEditor.view.json';
import { exportNote, subline, type Note } from './model';
import type { CodeBehind } from './NoteEditor.view.gen';

const FEEDBACK_MS = 2000;

/**
 * The open note: its name, what it is filed under, and the page to write on. The app pushes `note` and `saveState` in; the pane
 * raises onEdit {patch}, onAskDelete and onRetrySave. Copy and export are its own business.
 */
export default view(spec, {
  create() {
    this.inherited();
    this._feedbackTimer = null as ReturnType<typeof setTimeout> | null;
    this._copyToken = 0;
    this._lastNoteId = null as string | null;
    onDestroy(this, () => {
      if (this._feedbackTimer) clearTimeout(this._feedbackTimer);
    });
    this.$.title.setPrompt(t('Add a title'));
    this.$.title.setLabel(t('Note title'));
    this.saveStateChanged();
    this.noteChanged();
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
  pinPicked(_sender, event) {
    this.doEdit({ patch: { pinned: !!event['value'] } });
    return true;
  },
  retry() {
    this.doRetrySave();
    return true;
  },

  // The Note menu.
  openMenu() {
    this.$.menu.show();
    return true;
  },
  menuAction(_sender, event) {
    const note = this.note as Note | null;
    if (!note) return true;
    if (event['action'] === 'copy') void this.copy(note);
    else if (event['action'] === 'export') exportNote(note);
    else this.doAskDelete();
    return true;
  },
  async copy(note: Note) {
    const token = ++(this._copyToken as number);
    let ok = false;
    try {
      await navigator.clipboard.writeText(note.title ? `${note.title}\n\n${note.body}` : note.body);
      ok = true;
    } catch {
      // No clipboard, or it said no.
    }
    if (this.destroyed || token !== this._copyToken) return;
    this.say(ok ? t('Copied') : t('Could not copy'));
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

  // Published properties pushed in by the app.
  noteChanged() {
    const note = this.note as Note | null;
    const nextId = note?.id ?? null;
    if (nextId !== this._lastNoteId) {
      this._lastNoteId = nextId;
      (this._copyToken as number)++;
      this.say('');
    }
    if (!note) return;
    const { title, about, category, body, pinned } = this.$;
    title.setText(note.title);
    about.setContent(subline(note));
    category.setValue(note.category || 'General');
    body.setValue(note.body);
    pinned.setValue(!!note.pinned);
  },
  saveStateChanged() {
    this.$.save.setState(this.saveState);
    this.$.alert.setFailed(this.saveState === 'error');
  },
  feedbackChanged() {
    this.$.save.setNote(this.feedback);
  },
} satisfies CodeBehind);
