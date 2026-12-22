import { t } from '@pyxis/app-sdk';
import { view } from '@pyxis/app-sdk/duyo';
import { type Component } from '@duyojs/duyo';
import spec from './TaskLists.view.json';
import { CUSTOM_LISTS, SMART_LISTS, type Counts } from './model';
import type { CodeBehind } from './TaskLists.view.gen';
import type { ViewItem } from './ViewRow';
import './ViewRow';

/** The sidebar: views, lists with counts, and the progress meter. State comes in, onPickList goes out. */
export default view(spec, {
  create() {
    this.inherited();
    this.draw();
  },

  pickList(sender: Component) {
    this.doPickList({ id: (sender['item'] as ViewItem).id });
    return true;
  },

  /** Takes `{ counts, selectedList, progress }`; each missing key keeps its value. */
  update(state: { counts?: Counts; selectedList?: string; progress?: number }) {
    if (state.counts !== undefined) this.setCounts(state.counts);
    if (state.selectedList !== undefined) this.setSelectedList(state.selectedList);
    if (state.progress !== undefined) this.setProgress(state.progress);
    this.draw();
  },

  draw() {
    const counts = this.counts as Record<string, number>;
    const rows = (lists: readonly { id: string; label: string }[]) =>
      lists.map((l): ViewItem => ({ ...l, count: counts[l.id] ?? 0, selected: l.id === this.selectedList }));
    this.$.smart.setItems(rows(SMART_LISTS));
    this.$.custom.setItems(rows(CUSTOM_LISTS));
    const done = counts.done ?? 0;
    this.$.summary.setContent(t('{open} open\u2002·\u2002{done} done', { open: (counts.all ?? 0) - done, done }));
    this.$.bar.setValue(this.progress);
  },
} satisfies CodeBehind);
