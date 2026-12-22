import { view } from '@pyxis/app-sdk/duyo';
import spec from './TaskPill.view.json';
import type { PillItem } from './model';
import type { CodeBehind } from './TaskPill.view.gen';

/** A date or priority choice. Expose the same selection to CSS and assistive technology. */
export default view(spec, {
  create() {
    this.inherited();
    this.itemChanged();
  },
  itemChanged() {
    const item = this.item as PillItem | null;
    if (!item) return;
    this.setContent(item.label);
    this.set('active', item.active);
  },
} satisfies CodeBehind);
