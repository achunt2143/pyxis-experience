import { view } from '@pyxis/app-sdk/duyo';
import spec from './FilesCrumb.view.json';
import type { CodeBehind } from './FilesCrumb.view.gen';

export interface CrumbItem {
  label: string;
  path: string;
  first: boolean;
  last: boolean;
}

/** One breadcrumb: a chevron (not on the first) and a button (the last is highlighted). */
export default view(spec, {
  create() {
    this.inherited();
    this.itemChanged();
  },

  itemChanged() {
    const crumb = this.item as CrumbItem | null;
    if (!crumb) return;
    this.$.button.setFirst(crumb.first);
    this.$.button.setContent(crumb.label);
    this.$.button.setCurrent(crumb.last);
  },
} satisfies CodeBehind);
