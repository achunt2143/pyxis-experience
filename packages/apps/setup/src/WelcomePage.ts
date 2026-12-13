import { view } from '@duyojs/duyo';
import type { SetupMode } from '@pyxis/app-sdk';
import spec from './WelcomePage.view.json';
import type { CodeBehind } from './WelcomePage.view.gen';

export interface WelcomeInfo {
  mode: SetupMode | null;
  version: string;
}

/** The first page. Live mode also offers "Try Pyxis" (raises onTry); Next is the app's footer. */
export default view(spec, {
  create() {
    this.inherited();
    this.infoChanged();
  },
  tryTap() {
    this.doTry();
    return true;
  },
  infoChanged() {
    const { mode, version } = this.info as Partial<WelcomeInfo>;
    const live = mode === 'live';
    const $ = this.$;
    $.heading.setContent(live ? 'Install Pyxis' : 'Welcome to Pyxis');
    $.lead.setContent(
      live
        ? `This will install Pyxis${version ? ` ${version}` : ''} on this computer. It takes a few minutes, and you choose the disk before anything is written.`
        : 'This computer is almost ready. Choose your language and keyboard, then make the account you will sign in with.'
    );
    $.tryRow.setShowing(live);
  },
} satisfies CodeBehind);
