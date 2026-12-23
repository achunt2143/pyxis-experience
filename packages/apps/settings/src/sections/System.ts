import type { Component, ComponentEvent } from '@duyojs/duyo';
import { t } from '@pyxis/app-sdk';
import { view } from '@pyxis/app-sdk/duyo';
import '../islands';
import '../parts/DrillRow';
import spec from './System.view.json';
import type { CodeBehind } from './System.view.gen';

/** System: the screen and power, what opens beside it (displays, access, permissions), and sleep, restart and shut down. A press raises `onRequest {action}`; the app confirms and acts. */
export default view(spec, {
  create() {
    this.inherited();
    this.statusChanged();
  },
  openDrill(sender: Component) {
    this.doDrill({ drill: sender['drill'] });
    return true;
  },
  drillChanged() {
    const { displays, access, permissions } = this.$;
    for (const row of [displays, access, permissions]) row.setOpen(row.drill === this.drill);
  },
  askReset(_sender: Component, event: ComponentEvent) {
    this.doAsk({
      what: {
        title: t('Reset every setting?'),
        confirm: t('Reset'),
        body: t('Pyxis goes back to how it was when new. Your files, apps and accounts stay.'),
        run: event['run'],
      },
    });
    return true;
  },
  askSleep() {
    this.doRequest({ action: 'sleep' });
    return true;
  },
  askReboot() {
    this.doRequest({ action: 'reboot' });
    return true;
  },
  askShutdown() {
    this.doRequest({ action: 'shutdown' });
    return true;
  },
  /** What the app is doing about it ("Rebooting system..."), pushed in. */
  statusChanged() {
    this.$.statusBox.setShowing(this.status !== '');
    this.$.statusBox.setContent(this.status);
  },
} satisfies CodeBehind);
