import { view } from '@pyxis/app-sdk/duyo';
import spec from './BrowserPill.view.json';
import type { CodeBehind } from './BrowserPill.view.gen';

/** What the app gives a view-selector pill. */
export interface PillItem {
  id: 'speedDial' | 'bookmarks' | 'history';
  label: string;
  count: number;
}

/** One of the three view pills ("Top Sites", "Bookmarks", "History") with its count. */
export default view(spec, {
  create() {
    this.inherited();
    this.itemChanged();
  },
  itemChanged() {
    const item = this.item as PillItem | null;
    if (!item) return;
    this.setContent(item.label);
    this.set('count', item.count);
  },
} satisfies CodeBehind);
