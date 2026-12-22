import { view } from '@pyxis/app-sdk/duyo';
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
  choose() {
    this.doChoose();
    return true;
  },
  paint() {
    const item = this.item as ChoiceItem | null;
    if (!item) return;
    const disabled = item.disabled === true;
    const { option, title, detail } = this.$;
    title.setContent(item.title);
    detail.setContent([item.subtitle, disabled && item.note].filter(Boolean).join(' · '));
    // Each wizard page has its own row attribute and native radio group.
    const group = this.attrName || 'data-setup-choice';
    option.setGroup(group);
    option.setValue(item.id);
    option.setChecked(this.selected && !disabled);
    option.setDisabled(disabled);
    option.setAttributes({ [group]: item.id });
  },
} satisfies CodeBehind);
