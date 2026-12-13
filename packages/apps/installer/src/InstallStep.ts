import { view } from '@duyojs/duyo';
import type { InstallProgress, PackageInfo } from '@pyxis/app-sdk';
import spec from './InstallStep.view.json';
import { PHASE_LABEL, phasePercent } from './model';
import type { CodeBehind } from './InstallStep.view.gen';

export interface InstallInfo {
  pkg: PackageInfo | null;
  progress: InstallProgress;
  installError: string | null;
}

/**
 * Step 3: live install progress. The app pushes `info` on every progress signal; the whole
 * step is a handful of nodes whose properties each change at most a few times per install,
 * so it needs no island.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.infoChanged();
  },

  retryTap() {
    const { pkg } = this.info as Partial<InstallInfo>;
    if (pkg) this.doRetry({ pkg });
    return true;
  },

  infoChanged() {
    const { pkg, progress, installError } = this.info as Partial<InstallInfo>;
    const phase = progress?.phase ?? 'idle';
    const $ = this.$;
    const isFailed = phase === 'failed';
    // A failure is said once, in the box below; the heading and line above it
    // would only repeat it.
    $.phase.setShowing(!isFailed);
    $.phase.setContent(PHASE_LABEL[phase]);
    $.bar.setValue(phasePercent(phase));
    $.bar.setColor(isFailed ? 'red' : 'blue');
    $.message.setShowing(!isFailed);
    $.message.setContent(progress?.message ?? '');
    const busy = phase !== 'failed' && phase !== 'done';
    $.busy.setShowing(busy && Boolean(pkg));
    $.failed.setShowing(isFailed);
    $.failed.setAttributes(isFailed ? { role: 'alert', 'data-install-error': true } : {});
    $.failText.setContent(installError ?? progress?.message ?? '');
    $.retry.setDisabled(!pkg);
  },
} satisfies CodeBehind);
