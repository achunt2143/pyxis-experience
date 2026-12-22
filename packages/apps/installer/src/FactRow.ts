import { view } from '@pyxis/app-sdk/duyo';
import spec from './FactRow.view.json';
import type { CodeBehind } from './FactRow.view.gen';

/** A name on the left and what it is on the right. `item` is `{ name, value }`. */
export default view(spec, {
  create() {
    this.inherited();
    this.itemChanged();
  },
  itemChanged() {
    const fact = this.item as { name: string; value: string } | null;
    if (!fact) return;
    this.$.name.setContent(fact.name);
    this.$.value.setContent(fact.value);
  },
} satisfies CodeBehind);
