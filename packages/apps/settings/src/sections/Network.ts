import { onDestroy, view } from '@pyxis/app-sdk/duyo';
import { getNetworkStatus, onNetworkChanged, type NetworkStatus, t } from '@pyxis/app-sdk';
import { present } from '../parts/present';
import spec from './Network.view.json';
import type { CodeBehind } from './Network.view.gen';

/** Network: what the network service says, as it changes; surfaces an error instead of spinning forever on failure. */
export default view(spec, {
  create() {
    this.inherited();
    this.draw();
    onDestroy(this, onNetworkChanged((status) => {
      this.setError('');
      this.setStatus(status);
      this.setLoadState('ready');
    }));
    void this.loadStatus();
  },
  async loadStatus() {
    this.setLoadState('loading');
    this.setError('');
    try {
      const status = await getNetworkStatus();
      if (this.destroyed) return;
      if (status) {
        this.setStatus(status);
        this.setLoadState('ready');
      } else {
        this.setStatus(null);
        this.setError(t('The network service didn’t answer.'));
        this.setLoadState('error');
      }
    } catch (err) {
      if (this.destroyed) return;
      this.setStatus(null);
      this.setError(err instanceof Error ? err.message : String(err));
      this.setLoadState('error');
    }
  },
  statusChanged() {
    this.draw();
  },
  loadStateChanged() {
    this.draw();
  },
  errorChanged() {
    this.draw();
  },
  draw() {
    const network = this.status as NetworkStatus | null;
    const loadState = this.loadState as string;
    const { loading, panel, errorRow, badge, netIcon, headline, detail } = this.$;
    loading.setShowing(loadState === 'loading');
    panel.setShowing(loadState === 'ready' && !!network);
    errorRow.setContent(this.error);
    present(errorRow, loadState === 'error' && this.error !== '', { role: 'alert', 'data-network-error': true });
    if (loadState !== 'ready' || !network) return;
    const ok = network.connected;
    badge.addRemoveClass('off', !ok);
    netIcon.setIcon(ok ? 'Wifi' : 'WifiOff');
    headline.setContent(ok ? (network.ssid ? t('Connected to {ssid}', { ssid: network.ssid }) : t('Connected')) : t('Disconnected'));
    const type = !ok ? t('Check the cable, or join a Wi-Fi network below.') : /^wi-?fi$/i.test(network.type || '') ? t('Wi-Fi') : /^(ethernet|wired)$/i.test(network.type || '') ? t('Wired') : network.type || '';
    detail.setContent(type);
    detail.setShowing(type !== '');
  },
} satisfies CodeBehind);
