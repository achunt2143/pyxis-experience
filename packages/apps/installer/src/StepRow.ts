import { view } from '@pyxis/app-sdk/duyo';
import spec from './StepRow.view.json';
import { STEPS, sequenceNumber, stepName, stepWord, type StepRow } from './model';
import type { CodeBehind } from './StepRow.view.gen';

/** One step of the install. `item` is a StepRow; its state is a word first, the Spinner only sits beside it. */
export default view(spec, {
  create() {
    this.inherited();
    this.itemChanged();
  },
  itemChanged() {
    const step = this.item as StepRow | null;
    if (!step) return;
    const name = stepName(step.phase);
    const { num, title, message, spinner, state } = this.$;
    num.setContent(sequenceNumber(STEPS.indexOf(step.phase)));
    title.setContent(name);
    message.setContent(step.message);
    spinner.setShowing(step.state === 'running');
    state.setContent(stepWord(step.state));
    this.addRemoveClass('failed', step.state === 'failed');
    this.addRemoveClass('waiting', step.state === 'waiting');
  },
} satisfies CodeBehind);
