import {
  DEFAULT_WALLPAPER_ID, SETTING_KEYS, getBatteryStatus, getNetworkStatus, getPrivilegeState, getSessionState, getSetting,
  getUpdateState, listOutputs, onBatteryChanged, onNetworkChanged, onOutputChanged, onPrivilegeChanged, onSettingChange, onUpdateAvailable, onUpdateReady,
  isAnimationMode, isWallpaperId, type AudioOutput, type ThemePreference,
} from '@pyxis/app-sdk';
import type { RailState } from './model';

/** One setting as a part of the rail's state; a value that makes no sense reads as its default. */
const FROM_SETTING: Record<string, (raw: unknown) => RailState> = {
  [SETTING_KEYS.theme]: (v) => ({ theme: v === 'dark' || v === 'auto' ? (v as ThemePreference) : 'light' }),
  [SETTING_KEYS.wallpaper]: (v) => ({ wallpaper: isWallpaperId(v) ? v : DEFAULT_WALLPAPER_ID }),
  [SETTING_KEYS.animations]: (v) => ({ animations: isAnimationMode(v) ? v : 'full' }),
  [SETTING_KEYS.textScale]: (v) => ({ textScale: typeof v === 'number' ? v : 100 }),
  [SETTING_KEYS.clock24h]: (v) => ({ hour24: v === true }),
  [SETTING_KEYS.lockAfter]: (v) => ({ lockAfter: typeof v === 'number' ? v : null }),
};

/**
 * Keeps the rail's lines current by their signals; the network, the battery and the
 * account are also read when `ask` is called (nothing announces the account). A service
 * that doesn't answer leaves its line as it was.
 */
export function watchRail(tell: (part: RailState) => void): { ask: () => void; stop: () => void } {
  let live = true;
  const say = (part: RailState) => {
    if (live) tell(part);
  };
  const read = <T,>(answer: Promise<T>, part: (value: T) => RailState) => {
    void answer.then((value) => say(part(value))).catch(() => {});
  };
  const outputs = (list: AudioOutput[]) => say({ output: list.find((o) => o.isDefault)?.description });
  const update = () => read(getUpdateState(), (v) => ({ update: v }));

  for (const [key, part] of Object.entries(FROM_SETTING)) read(getSetting(key), part);
  void listOutputs().then(outputs).catch(() => {});
  update();
  read(getPrivilegeState(), (v) => ({ access: v.grants.length }));
  const off = [
    onSettingChange(({ key, value }) => {
      const part = FROM_SETTING[key];
      if (part) say(part(value));
    }),
    onOutputChanged(outputs),
    onNetworkChanged((v) => say({ network: v })),
    onBatteryChanged((v) => say({ battery: v })),
    onUpdateAvailable(update),
    onUpdateReady(update),
    onPrivilegeChanged((v) => say({ access: v.grants.length })),
  ];
  return {
    ask() {
      read(getNetworkStatus(), (v) => ({ network: v }));
      read(getBatteryStatus(), (v) => ({ battery: v }));
      read(getSessionState(), (v) => ({ session: v }));
    },
    stop() {
      live = false;
      off.forEach((f) => f());
    },
  };
}
