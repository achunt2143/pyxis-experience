import { view } from '@duyojs/duyo';
import type { SetupMode } from '@pyxis/app-sdk';
import spec from './WelcomePage.view.json';
import iconUrl from '../assets/icon.png';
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
    $.heading.setContent('Pyxis');
    $.lead.setContent(version ? `Version ${version}` : '');
    $.lead.setShowing(Boolean(version));
    $.icon.setSrc(iconUrl);
    $.icon.setAlt('');
    $.startLabel.setContent(live ? 'Install' : 'Get started');
    $.try.setShowing(live);
  },
} satisfies CodeBehind);
