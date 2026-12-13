import { view } from '@duyojs/duyo';
import spec from './Fact.view.json';
import type { CodeBehind } from './Fact.view.gen';

/** One "label: value" line of the Summary. */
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
    const { caption, value, detail } = this.$;
    caption.setContent(this.label);
    value.setContent(this.text);
    detail.setContent(this.sub);
    detail.setShowing(this.sub !== '');
  },
} satisfies CodeBehind);
