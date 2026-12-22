import { view } from '@pyxis/app-sdk/duyo';
import type { SetupMode } from '@pyxis/app-sdk';
import spec from './WelcomePage.view.json';
import { t } from '@pyxis/app-sdk';
import type { CodeBehind } from './WelcomePage.view.gen';

export interface WelcomeInfo {
  mode: SetupMode | null;
  version: string;
}

/** The first page, outside the Wizard: Install / Get started (raises onStart), and in live mode Try Pyxis (onTry). */
export default view(spec, {
  create() {
    this.inherited();
    this.infoChanged();
  },
  startTap() {
    this.doStart();
    return true;
  },
  tryTap() {
    this.doTry();
    return true;
  },
  infoChanged() {
    const { mode, version } = this.info as Partial<WelcomeInfo>;
    const live = mode === 'live';
    const $ = this.$;
    $.lead.setContent(live
      ? t('Try Pyxis without changing your disk, or install it on this computer.')
      : version ? t('Version {version}', { version }) : '');
    $.lead.setShowing(live || Boolean(version));
    $.startLabel.setContent(live ? t('Install Pyxis') : t('Get started'));
    $.try.setShowing(live);
  },
} satisfies CodeBehind);
