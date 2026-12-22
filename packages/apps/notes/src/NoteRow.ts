import { t } from '@pyxis/app-sdk';
import { view } from '@pyxis/app-sdk/duyo';
import spec from './NoteRow.view.json';
import { bodyBelowTitle, categoryName, displayTitle, formatRelativeDate, snippetOf, type Note } from './model';
import type { CodeBehind } from './NoteRow.view.gen';

/**
 * One row of the notes list. `item` is the Note (set by the Repeater); the list sets the
 * rest from `place()`: which note is open, the group it starts, whether to name its category.
 */
export default view(spec, {
  create() {
    this.inherited();
    this._category = false;
    this.itemChanged();
    this.selectedChanged();
  },

  /** A group's name is not part of the note under it. */
  tapGroup() {
    return true;
  },

  itemChanged() {
    const note = this.item as Note | null;
    if (!note) return;
    const text = snippetOf(bodyBelowTitle(note)) || (note.body.trim() ? '' : t('Empty note'));
    this.$.title.setContent(displayTitle(note));
    this.$.snippet.setContent(
      this._category ? [categoryName(note.category || 'General'), text].filter(Boolean).join(' · ') : text
    );
    this.updateDate();
  },
  updateDate() {
    const note = this.item as Note | null;
    if (note) this.$.date.setContent(formatRelativeDate(note.updatedAt));
  },
  place(group: string, category: boolean) {
    this.$.groupName.setShowing(group !== '');
    this.$.groupName.setContent(group);
    if (category === this._category) return;
    this._category = category;
    this.itemChanged();
  },

  selectedChanged() {
    const open = !!this.selected;
    this.$.option.addRemoveClass('on', open);
    this.$.option.set('attributes', { 'aria-current': open ? 'true' : 'false' });
  },
} satisfies CodeBehind);
