import { t } from '@pyxis/app-sdk';
import { view } from '@pyxis/app-sdk/duyo';
import type { PackageInfo } from '@pyxis/app-sdk';
import spec from './PackageRow.view.json';
import { nameOf, rowCaption, rowState, sequenceNumber } from './model';
import type { CodeBehind } from './PackageRow.view.gen';

/** One package in the list. `item` is the PackageInfo; `index` and `current` are set by the app. */
export default view(spec, {
  create() {
    this.inherited();
    this.draw();
  },
  itemChanged() {
    this.draw();
  },
  indexChanged() {
    this.draw();
  },
  currentChanged() {
    this.draw();
  },

  draw() {
    const pkg = this.item as PackageInfo | null;
    if (!pkg) return;
    const { num, title, caption, state } = this.$;
    num.setContent(sequenceNumber(this.index as number));
    title.setContent(nameOf(pkg));
    caption.setContent(rowCaption(pkg));
    state.setContent(rowState(pkg));
    this.set('selected', !!this.current);
    this.addRemoveClass('on', !!this.current);
    this.setAttributes({
      'aria-current': this.current ? 'true' : 'false',
      'aria-label': [nameOf(pkg), rowCaption(pkg), pkg.installedVersion ? t('Installed') : t('Available'), rowState(pkg)]
        .filter(Boolean)
        .join(', '),
    });
  },
} satisfies CodeBehind);
