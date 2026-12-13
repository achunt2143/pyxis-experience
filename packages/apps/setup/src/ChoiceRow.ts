import { view } from '@duyojs/duyo';
import spec from './ChoiceRow.view.json';
import type { CodeBehind } from './ChoiceRow.view.gen';

/** What the Choice page hands each row. `note` is why a disabled row is disabled. */
export interface ChoiceItem {
  id: string;
  title: string;
  subtitle?: string;
  disabled?: boolean;
  note?: string;
}

/**
 * One option of a pick-one list: a radio dot, a title, a hint, and for a row that can't be
 * chosen, the reason. `attrName` is the `data-*` attribute that carries the id (the Disk page
 * uses `data-setup-disk`), set by the page from `onSetupItem`.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.itemChanged();
  },
  itemChanged() {
    this.paint();
  },
  selectedChanged() {
    this.paint();
  },
  attrNameChanged() {
    this.paint();
  },
  paint() {
    const item = this.item as ChoiceItem | null;
    if (!item) return;
    const { title, sub, note } = this.$;
    const disabled = item.disabled === true;
    title.setContent(item.title);
    sub.setContent(item.subtitle ?? '');
    sub.setShowing(Boolean(item.subtitle));
    note.setContent(item.note ?? '');
    note.setShowing(disabled && Boolean(item.note));
    this.setDisabled(disabled);
    this.addRemoveClass('selected', this.selected && !disabled);
    this.addRemoveClass('disabled', disabled);
    const name = this.attrName as string;
    this.setAttributes({
      role: 'radio',
      'aria-checked': this.selected && !disabled,
      'aria-disabled': disabled,
      ...(name !== '' ? { [name]: item.id } : {}),
    });
  },
} satisfies CodeBehind);
