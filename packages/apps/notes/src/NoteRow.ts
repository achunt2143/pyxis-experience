import { t } from '@pyxis/app-sdk';
import { view } from '@pyxis/app-sdk/duyo';
import spec from './NoteRow.view.json';
import { displayTitle, snippetOf, type Note } from './model';
import type { CodeBehind } from './NoteRow.view.gen';

/** One row of the notes list. `item` is the Note (set by the Repeater); `selected` by the list. */
export default view(spec, {
  create() {
    this.inherited();
    this.itemChanged();
    this.selectedChanged();
  },

  // A separator belongs to the list, even though it lives in the next repeated row.
  skipDivider() { return true; },

  itemChanged() {
    const note = this.item as Note | null;
    if (!note) return;
    const { title, snippet, pin } = this.$;
    title.setContent(displayTitle(note));
    pin.setShowing(!!note.pinned);
    const text = snippetOf(note.title.trim() ? note.body : note.body.trimStart().replace(/^[^\n]*\n?/, ''));
    snippet.setShowing(Boolean(text) || !note.body.trim());
    snippet.setContent(text || t('Empty note'));
    snippet.addRemoveClass('empty', !text);
  },

  selectedChanged() {
    this.$.option.setSelected(!!this.selected);
  },
} satisfies CodeBehind);
