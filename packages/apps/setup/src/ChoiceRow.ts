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
 * One option of a pick-one list: a Remochi Item (its own selected look) inside a radio
 * button, as Settings' choices are. A row that can't be chosen shows the reason. `attrName` is the `data-*` attribute that carries the id (the Disk page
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
    const disabled = item.disabled === true;
    const selected = this.selected && !disabled;
    const { option } = this.$;
    option.setTitle(item.title);
    // A row that can't be chosen says why where its detail would be.
    option.setSubtitle((disabled && item.note ? [item.subtitle, item.note].filter(Boolean).join(' · ') : item.subtitle) || undefined);
    option.setSelected(selected);
    option.setDisabled(disabled);
    this.setDisabled(disabled);
    const name = this.attrName as string;
    this.setAttributes({
      role: 'radio',
      'aria-checked': selected,
      'aria-disabled': disabled,
      ...(name !== '' ? { [name]: item.id } : {}),
    });
  },
} satisfies CodeBehind);
