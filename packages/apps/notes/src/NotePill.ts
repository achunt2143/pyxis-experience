import { view } from '@pyxis/app-sdk/duyo';
import spec from './NotePill.view.json';
import type { CodeBehind } from './NotePill.view.gen';

/** What the list gives a pill: `{ id: 'Work', count: 3, active: false }`. */
export interface PillItem {
  id: string;
  count: number;
  active: boolean;
}

export default view(spec, {
  create() {
    this.inherited();
    this.itemChanged();
  },

  itemChanged() {
    const item = this.item as PillItem | null;
    if (!item) return;
    this.setContent(item.id);
    this.set('active', item.active);
    this.set('count', item.count);
  },
} satisfies CodeBehind);
