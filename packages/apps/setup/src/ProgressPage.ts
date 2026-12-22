import { t } from '@pyxis/app-sdk';
import { view } from '@pyxis/app-sdk/duyo';
import type { SetupStep } from '@pyxis/app-sdk';
import spec from './ProgressPage.view.json';
import { STEP_LABELS } from './model';
import type { CodeBehind } from './ProgressPage.view.gen';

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

/**
 * Progress from `SetupProgress`, on one Remochi panel: the spinner, the step being done in the
 * Wizard's title type, where it is in the run, and the bar. Raises onBack after a failure.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.infoChanged();
  },
  backTap() {
    this.doBack();
    return true;
  },
  infoChanged() {
    const info = this.info as Partial<ProgressInfo>;
    const $ = this.$;
    const failed = Boolean(info.error);
    const order = info.steps ?? [];
    const step = info.step ?? null;
    const at = step ? order.indexOf(step) : -1;
    const pct = Math.round((info.progress ?? 0) * 100);
    $.spinner.setShowing(!failed);
    $.spinner.setActive(!failed);
    $.failIcon.setShowing(failed);
    $.heading.setContent(
      failed ? t('The install did not finish') : step ? STEP_LABELS[step] : info.accountOnly ? STEP_LABELS.account : t('Getting ready')
    );
    $.count.setContent(!failed && order.length > 1 && at >= 0 ? t('Step {number} of {total}', { number: at + 1, total: order.length }) : '');
    $.count.setShowing(!failed && order.length > 1);
    $.bar.setShowing(!failed && !info.accountOnly);
    $.bar.setValue(pct);
    $.bar.setAttributes({ 'data-setup-progress': pct, role: 'progressbar', 'aria-valuenow': pct });
    $.heading.setAttributes({ 'aria-live': 'polite', ...(step ? { 'data-setup-step': step, 'data-setup-step-state': failed ? 'failed' : 'active' } : {}) });
    $.failed.setShowing(failed);
    $.failed.setAttributes(failed ? { role: 'alert', 'data-setup-error': true } : {});
    $.failText.setContent(info.error ?? '');
    $.back.setShowing(failed);
  },
} satisfies CodeBehind);
