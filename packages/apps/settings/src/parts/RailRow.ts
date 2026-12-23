import { view } from '@pyxis/app-sdk/duyo';
import spec from './RailRow.view.json';
import { createElement } from 'react';
import { RailGlyph } from '../glyph';
import type { SectionDef } from '../model';
import type { CodeBehind } from './RailRow.view.gen';

/** What the rail gives a row: the section and whether it is the open one. */
export interface RailItem {
  id: string;
  section: SectionDef;
  /** How it stands now. */
  caption: string;
  selected: boolean;
}

/** One entry of the section rail. `data-settings-section` (the suites' selector) is on the focusable Item. */
export default view(spec, {
  create() {
    this.inherited();
    this.itemChanged();
  },
  itemChanged() {
    const item = this.item as RailItem | null;
    if (!item) return;
    const { section, caption, selected } = item;
    this.$.item.setAttributes({
      'data-settings-section': section.id,
      'aria-label': `${section.label}. ${caption}`,
      ...(selected ? { 'aria-current': 'page' } : {}),
    });
    const row = this.$.item;
    row.setSubtitle(caption);
    row.setTitle(section.label);
    row.setSelected(selected);
    row.setIcon(createElement(RailGlyph, { icon: section.icon, color: section.color, bg: section.bg, selected }));
  },
} satisfies CodeBehind);
