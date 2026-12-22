import { view } from '@pyxis/app-sdk/duyo';
import type { SwatchItem } from '../usersModel';
import spec from './Swatch.view.json';
import type { CodeBehind } from './Swatch.view.gen';

/** The colour sample belongs to the label. Remochi owns the selection mark. */
export default view(spec, {
  create() {
    this.inherited();
    this.itemChanged();
  },
  choose() {
    this.doChoose();
    return true;
  },
  itemChanged() {
    const item = this.item as SwatchItem | null;
    if (!item) return;
    const { option, sample } = this.$;
    sample.setContent(item.name);
    sample.setStyle(`border-inline-start:.65rem solid ${item.hex};padding-inline-start:6px`);
    option.setValue(item.hex);
    option.setChecked(item.checked);
    option.setAttributes({ 'data-profile-accent': item.hex });
  },
} satisfies CodeBehind);
