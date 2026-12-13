import { view } from '@duyojs/duyo';
import spec from './StepRow.view.json';
import type { CodeBehind } from './StepRow.view.gen';

/** One step of the install: a mark (done, active, failed, still to do) and its words. */
export default view(spec, {
  create() {
    this.inherited();
    this.paint();
  },
  itemChanged() {
    this.paint();
  },
  stateChanged() {
    this.paint();
  },
  paint() {
    const item = this.item as { id: string; label: string } | null;
    if (!item) return;
    const state = this.state as string;
    this.$.label.setContent(item.label);
    this.$.mark.setContent(state === 'done' ? '✓' : state === 'failed' ? '!' : state === 'active' ? '…' : '');
    for (const s of ['done', 'active', 'failed', 'todo']) this.addRemoveClass(`is-${s}`, s === state);
    this.setAttributes({ 'data-setup-step': item.id, 'data-setup-step-state': state });
  },
} satisfies CodeBehind);
