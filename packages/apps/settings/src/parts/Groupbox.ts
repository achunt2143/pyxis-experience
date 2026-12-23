import { view } from '@pyxis/app-sdk/duyo';
import spec from './Groupbox.view.json';
import type { CodeBehind } from './Groupbox.view.gen';

/**
 * Related settings under a Label. With no `title` it is only the rows: a drill's Header names it. What the section writes inside
 * it (`components` where it is used) follows the Label. `group` is the `data-settings-group`
 * suites look for; the group's `aria-label` is its title.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.paint();
  },
  titleChanged() {
    this.paint();
  },
  groupChanged() {
    this.paint();
  },
  paint() {
    const title = String(this.title);
    this.$.label.setContent(title);
    this.$.label.setShowing(title !== '');
    this.setAttributes({ ...(title ? { 'aria-label': title } : {}), ...(this.group ? { 'data-settings-group': this.group } : {}) });
  },
} satisfies CodeBehind);
