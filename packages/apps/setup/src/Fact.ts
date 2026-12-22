import { view } from '@pyxis/app-sdk/duyo';
import spec from './Fact.view.json';
import type { CodeBehind } from './Fact.view.gen';

/** One "label: value" line of the Summary. */
/** A label and its value: a Remochi compact Item, title the label, the value on the right. */
export default view(spec, {
  create() {
    this.inherited();
    this.paint();
  },
  labelChanged() {
    this.paint();
  },
  textChanged() {
    this.paint();
  },
  subChanged() {
    this.paint();
  },
  paint() {
    const { item } = this.$;
    item.setTitle(this.label);
    item.setRightContent(this.sub !== '' ? `${this.text} · ${this.sub}` : this.text);
  },
} satisfies CodeBehind);
