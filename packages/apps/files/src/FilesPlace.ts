import { view } from '@pyxis/app-sdk/duyo';
import { createElement } from 'react';
import { placeGlyphs } from './entryGlyph';
import { waterdrop } from '@pyxis/app-sdk';
import spec from './FilesPlace.view.json';
import type { CodeBehind } from './FilesPlace.view.gen';
import type { Place } from './model';

/** A sidebar place: `item` is `Place & { system }`, `selected` is set by the sidebar. */
export type PlaceItem = Place & { system: boolean };

/**
 * One remochi `Item`. Its `icon` is a React node (a tinted box round a glyph), which Duyo data
 * cannot express, so the code-behind builds it: a published property holds any value.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.itemChanged();
  },

  itemChanged() {
    const place = this.item as PlaceItem | null;
    if (!place) return;
    this.$.item.setTitle(place.name);
    this.paint();
  },

  selectedChanged() {
    this.paint();
  },

  paint() {
    const place = this.item as PlaceItem | null;
    if (!place) return;
    const selected = this.selected as boolean;
    const key = `${place.id}:${selected}`;
    if (this._painted === key) return;
    this._painted = key;
    const Glyph = placeGlyphs[place.id as keyof typeof placeGlyphs] ?? placeGlyphs.documents;
    const rest = place.system ? 'var(--mochi-text-muted)' : 'var(--mochi-primary)';
    this.$.item.setSelected(selected);
    this.$.item.setIcon(
      createElement(
        'div',
        {
          style: {
            width: '28px',
            height: '28px',
            borderRadius: waterdrop(28),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: selected ? 'var(--mochi-primary)' : 'var(--mochi-hover)',
            color: selected ? 'var(--mochi-primary-text)' : rest,
            transition: 'background-color var(--mochi-duration-control) var(--mochi-ease-forward)',
          },
        },
        createElement(Glyph, { size: 17 })
      )
    );
  },
} satisfies CodeBehind);
