import { view } from '@duyojs/duyo';
import type { SetupStep } from '@pyxis/app-sdk';
import spec from './ProgressPage.view.json';
import { STEP_LABELS } from './model';
import type { CodeBehind } from './ProgressPage.view.gen';
import './StepRow';

export interface ProgressInfo {
  /** The steps this run walks, in order. */
  steps: SetupStep[];
  /** The step the service last reported, or null before the first signal. */
  step: SetupStep | null;
  /** 0..1 overall. */
  progress: number;
  /** A sentence for the user when the install failed; else empty. */
  error: string;
  /** First boot: this is only the account being made. */
  accountOnly: boolean;
}

/** Progress from `SetupProgress`: a bar, and the steps with where it is. Raises onBack after a failure. */
export default view(spec, {
  create() {
    this.inherited();
    this.infoChanged();
  },
  backTap() {
    this.doBack();
    return true;
  },
  setupRow(_sender, event) {
    const info = this.info as Partial<ProgressInfo>;
    const order = info.steps ?? [];
    const at = info.step ? order.indexOf(info.step) : -1;
    const idx = order.indexOf(event['item'].id as SetupStep);
    const failed = Boolean(info.error);
    const state = idx < at ? 'done' : idx === at ? (failed ? 'failed' : 'active') : 'todo';
    event['component'].setState(state);
    return true;
  },
  infoChanged() {
    const info = this.info as Partial<ProgressInfo>;
    const $ = this.$;
    const failed = Boolean(info.error);
    $.bar.setValue(Math.round((info.progress ?? 0) * 100));
    $.bar.setColor(failed ? 'red' : 'blue');
    $.bar.setAttributes({ 'data-setup-progress': Math.round((info.progress ?? 0) * 100), role: 'progressbar' });
    $.heading.setContent(failed ? 'Installation failed' : info.accountOnly ? 'Creating your account' : 'Installing Pyxis');
    $.lead.setShowing(!failed);
    $.steps.setItems((info.steps ?? []).map((id) => ({ id, label: STEP_LABELS[id] })));
    $.steps.refresh();
    $.failed.setShowing(failed);
    $.failed.setAttributes(failed ? { role: 'alert', 'data-setup-error': true } : {});
    $.failText.setContent(info.error ?? '');
  },
} satisfies CodeBehind);
