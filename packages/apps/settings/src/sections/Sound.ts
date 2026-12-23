import { type Component } from '@duyojs/duyo';
import {
  getInputVolume,
  SETTING_KEYS, setSetting,
  listInputs,
  listOutputs,
  onInputChanged,
  onInputVolumeChanged,
  onOutputChanged,
  playSystemSound,
  setDefaultInput,
  setDefaultOutput,
  setInputMuted as sendInputMuted,
  setInputVolume as sendInputVolume,
  setMuted as sendMuted,
  setVolume as sendVolume,
  type AudioInput,
  type AudioOutput,
  type SystemSound,
  type VolumeState,
  t,
  errorReason,
} from '@pyxis/app-sdk';
import { bindSetting, bindVolume, onDestroy, view } from '@pyxis/app-sdk/duyo';
import '../parts/OutputRow';
import { present } from '../parts/present';
import spec from './Sound.view.json';
import type { CodeBehind } from './Sound.view.gen';

/** How often a dragged slider may reach the audio service (every call runs `wpctl` on the device). */
const VOLUME_SEND_MS = 80;
/**
 * How long after a change made here the service's VolumeChanged signals are taken as echoes
 * of it: each comes back a beat behind the drag, carrying an older level than the slider shows.
 */
const ECHO_GRACE_MS = 400;

/** Renders a shared volume/mute channel (master output or microphone input). */
function renderVolumeChannel(
  controls: {
    empty: Component;
    group: Component;
    slider: Component;
    muteIcon: Component;
    muteBtn: Component;
    level: Component;
  },
  volume: number | null,
  muted: boolean,
  labels: { activeIcon: string; mutedIcon: string; muteLabel: string; unmuteLabel: string; extraAttrs?: Record<string, unknown> }
) {
  controls.empty.setShowing(volume === null);
  controls.group.setShowing(volume !== null);
  if (volume === null) return;
  controls.slider.setValue(volume);
  controls.muteIcon.setIcon(muted || volume === 0 ? labels.mutedIcon : labels.activeIcon);
  controls.muteBtn.addRemoveClass('muted', muted);
  const title = muted ? labels.unmuteLabel : labels.muteLabel;
  controls.muteBtn.setAttributes({ ...(labels.extraAttrs ?? {}), title, 'aria-label': title });
  controls.level.setContent(muted ? t('Muted') : `${volume}%`);
  controls.level.setStyle(
    `min-width:48px;flex-shrink:0;text-align:right;font-size:0.82rem;font-weight:600;color:${
      muted ? 'var(--mochi-error)' : 'var(--mochi-text)'
    }`
  );
}

/**
 * Sound: master output volume/devices, microphone input volume/devices, and system sound
 * previews through `org.pyxis.audio` and `org.pyxis.sound`.
 */
export default view(spec, {
  create() {
    this.inherited();
    bindSetting<number>(this, SETTING_KEYS.alertVolume, 'alertVolume', 100, (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100 ? v : undefined);
    bindSetting<boolean>(this, SETTING_KEYS.startupSound, 'startupSound', true, (v) => typeof v === 'boolean' ? v : undefined);
    bindSetting<boolean>(this, SETTING_KEYS.windowSounds, 'windowSounds', false, (v) => typeof v === 'boolean' ? v : undefined);
    bindSetting<boolean>(this, SETTING_KEYS.visualAlerts, 'visualAlerts', false, (v) => typeof v === 'boolean' ? v : undefined);
    this._lastLocal = 0;
    this._pending = null as number | null;
    this._timer = null as ReturnType<typeof setTimeout> | null;
    this._confirmedVolume = null as number | null;
    this._lastInputLocal = 0;
    this._pendingInput = null as number | null;
    this._inputTimer = null as ReturnType<typeof setTimeout> | null;
    this._confirmedInputVolume = null as number | null;
    onDestroy(this, () => {
      if (this._timer) {
        clearTimeout(this._timer);
        this._timer = null;
      }
      if (this._pending !== null) {
        const pending = this._pending as number;
        this._pending = null;
        void sendVolume(pending).catch(() => {});
      }
      if (this._inputTimer) {
        clearTimeout(this._inputTimer);
        this._inputTimer = null;
      }
      if (this._pendingInput !== null) {
        const pendingInput = this._pendingInput as number;
        this._pendingInput = null;
        void sendInputVolume(pendingInput).catch(() => {});
      }
    });

    bindVolume(this, 'audioState');
    void listOutputs()
      .then((list) => {
        if (!this.destroyed) this.setOutputList(list);
      })
      .catch((err) => {
        if (!this.destroyed) this.setError(t('Could not load output devices: {reason}', { reason: errorReason(err) }));
      });
    const offOutputs = onOutputChanged((list) => {
      if (!this.destroyed) this.setOutputList(list);
    });
    onDestroy(this, offOutputs);

    void getInputVolume()
      .then((state) => {
        if (!this.destroyed && state) this.setInputState(state);
      })
      .catch((err) => {
        if (!this.destroyed) this.setError(t('Could not read microphone state: {reason}', { reason: errorReason(err) }));
      });
    const offInputVol = onInputVolumeChanged((state) => {
      if (!this.destroyed) this.setInputState(state);
    });
    onDestroy(this, offInputVol);

    void listInputs()
      .then((list) => {
        if (!this.destroyed) this.setInputList(list);
      })
      .catch((err) => {
        if (!this.destroyed) this.setError(t('Could not load input devices: {reason}', { reason: errorReason(err) }));
      });
    const offInputs = onInputChanged((list) => {
      if (!this.destroyed) this.setInputList(list);
    });
    onDestroy(this, offInputs);

    this.draw();
    this.drawInput();
    this.outputListChanged();
    this.inputListChanged();
    this.alertVolumeChanged();
    this.startupSoundChanged();
    this.windowSoundsChanged();
    this.visualAlertsChanged();
    this.errorChanged();
  },

  /** The service's state, unless it is the echo of a change this slider just made. */
  audioStateChanged() {
    const state = this.audioState as VolumeState | null;
    if (!state) return;
    if (Date.now() - (this._lastLocal as number) < ECHO_GRACE_MS) return;
    this._confirmedVolume = state.volume;
    this.setVolume(state.volume);
    this.setMuted(state.muted);
  },
  inputStateChanged() {
    const state = this.inputState as VolumeState | null;
    if (!state) return;
    if (Date.now() - (this._lastInputLocal as number) < ECHO_GRACE_MS) return;
    this._confirmedInputVolume = state.volume;
    this.setInputVolume(state.volume);
    this.setInputMuted(state.muted);
  },
  volumeChanged() {
    this.draw();
  },
  mutedChanged() {
    this.draw();
  },
  inputVolumeChanged() {
    this.drawInput();
  },
  inputMutedChanged() {
    this.drawInput();
  },
  outputListChanged() {
    this.$.outputs.setItems(this.outputList as AudioOutput[]);
  },
  inputListChanged() {
    this.$.inputs.setItems(this.inputList as AudioInput[]);
  },
  errorChanged() {
    const { errorRow } = this.$;
    errorRow.setContent(this.error);
    present(errorRow, this.error !== '', { role: 'alert', 'data-sound-error': true });
  },
  alertVolumeChanged() {
    const silent = this.alertVolume === 0;
    this.$.tone.setDisabled(silent);
    this.$.previewError.setDisabled(silent);
    this.$.previewSuccess.setDisabled(silent);
    this.$.previewNotification.setDisabled(silent);
    this.$.alertSlider.setValue(this.alertVolume);
    this.$.alertLevel.setContent(`${this.alertVolume}%`);
  },
  startupSoundChanged() {
    this.$.previewBoot.setDisabled(!this.startupSound);
    this.$.startupToggle.setValue(this.startupSound);
  },
  windowSoundsChanged() {
    this.$.windowToggle.setValue(this.windowSounds);
  },
  visualAlertsChanged() {
    this.$.visualToggle.setValue(this.visualAlerts);
  },
  alertVolumeMoved(_sender, event) {
    const value = Math.round(Number(event['value']));
    const previous = this.alertVolume;
    this.setAlertVolume(value);
    void setSetting(SETTING_KEYS.alertVolume, value).catch(() => {
      if (this.destroyed || this.alertVolume !== value) return;
      this.setAlertVolume(previous);
      this.setError(t('Could not save alert volume.'));
    });
    return true;
  },
  toggleStartup(_sender, event) {
    const value = Boolean(event['value']);
    this.setStartupSound(value);
    void setSetting(SETTING_KEYS.startupSound, value).catch(() => {
      if (this.destroyed || this.startupSound !== value) return;
      this.setStartupSound(!value);
      this.setError(t('Could not save startup sound.'));
    });
    return true;
  },
  toggleWindows(_sender, event) {
    const value = Boolean(event['value']);
    this.setWindowSounds(value);
    void setSetting(SETTING_KEYS.windowSounds, value).catch(() => {
      if (this.destroyed || this.windowSounds !== value) return;
      this.setWindowSounds(!value);
      this.setError(t('Could not save window sounds.'));
    });
    return true;
  },
  toggleVisual(_sender, event) {
    const value = Boolean(event['value']);
    this.setVisualAlerts(value);
    void setSetting(SETTING_KEYS.visualAlerts, value).catch(() => {
      if (this.destroyed || this.visualAlerts !== value) return;
      this.setVisualAlerts(!value);
      this.setError(t('Could not save visual alerts.'));
    });
    return true;
  },

  async commitVolume(next: number) {
    try {
      const res = await sendVolume(next);
      if (this.destroyed) return;
      if (!res) {
        if (this._confirmedVolume !== null) this.setVolume(this._confirmedVolume);
        this.setError(t('Could not update output volume.'));
      } else {
        this._confirmedVolume = res.volume;
      }
    } catch (err) {
      if (!this.destroyed) {
        if (this._confirmedVolume !== null) this.setVolume(this._confirmedVolume);
        this.setError(t('Could not update output volume: {reason}', { reason: errorReason(err) }));
      }
    }
  },
  async commitInputVolume(next: number) {
    try {
      const res = await sendInputVolume(next);
      if (this.destroyed) return;
      if (!res) {
        if (this._confirmedInputVolume !== null) this.setInputVolume(this._confirmedInputVolume);
        this.setError(t('Could not update microphone volume.'));
      } else {
        this._confirmedInputVolume = res.volume;
      }
    } catch (err) {
      if (!this.destroyed) {
        if (this._confirmedInputVolume !== null) this.setInputVolume(this._confirmedInputVolume);
        this.setError(t('Could not update microphone volume: {reason}', { reason: errorReason(err) }));
      }
    }
  },

  volumeMoved(_sender, event) {
    const next = event['value'] as number;
    this._lastLocal = Date.now();
    this.setError('');
    this.setVolume(next);
    this._pending = next;
    if (this._timer) return true;
    this._timer = setTimeout(() => {
      this._timer = null;
      const pending = this._pending as number | null;
      this._pending = null;
      if (pending !== null) void this.commitVolume(pending);
    }, VOLUME_SEND_MS);
    return true;
  },
  inputVolumeMoved(_sender, event) {
    const next = event['value'] as number;
    this._lastInputLocal = Date.now();
    this.setError('');
    this.setInputVolume(next);
    this._pendingInput = next;
    if (this._inputTimer) return true;
    this._inputTimer = setTimeout(() => {
      this._inputTimer = null;
      const pending = this._pendingInput as number | null;
      this._pendingInput = null;
      if (pending !== null) void this.commitInputVolume(pending);
    }, VOLUME_SEND_MS);
    return true;
  },
  async toggleMute() {
    const prev = Boolean(this.muted);
    const next = !prev;
    this._lastLocal = Date.now();
    this.setError('');
    this.setMuted(next);
    try {
      const res = await sendMuted(next);
      if (this.destroyed) return true;
      if (!res) {
        this.setMuted(prev);
        this.setError(t('Could not update mute state.'));
      } else {
        this._confirmedVolume = res.volume;
        this.setMuted(res.muted);
        this.setVolume(res.volume);
      }
    } catch (err) {
      if (!this.destroyed) {
        this.setMuted(prev);
        this.setError(t('Could not update mute state: {reason}', { reason: errorReason(err) }));
      }
    }
    return true;
  },
  async toggleInputMute() {
    const prev = Boolean(this.inputMuted);
    const next = !prev;
    this._lastInputLocal = Date.now();
    this.setError('');
    this.setInputMuted(next);
    try {
      const res = await sendInputMuted(next);
      if (this.destroyed) return true;
      if (!res) {
        this.setInputMuted(prev);
        this.setError(t('Could not update microphone mute state.'));
      } else {
        this._confirmedInputVolume = res.volume;
        this.setInputMuted(res.muted);
        this.setInputVolume(res.volume);
      }
    } catch (err) {
      if (!this.destroyed) {
        this.setInputMuted(prev);
        this.setError(t('Could not update microphone mute state: {reason}', { reason: errorReason(err) }));
      }
    }
    return true;
  },
  async playTone() {
    this.setError('');
    try {
      const ok = await playSystemSound('notification');
      if (!this.destroyed && !ok) this.setError(t('Could not play test tone.'));
    } catch (err) {
      if (!this.destroyed) {
        this.setError(t('Could not play test tone: {reason}', { reason: errorReason(err) }));
      }
    }
    return true;
  },
  async previewSound(sender: Component) {
    const name = sender['soundName'] as SystemSound | undefined;
    if (!name) return true;
    this.setError('');
    try {
      const ok = await playSystemSound(name);
      if (!this.destroyed && !ok) this.setError(t('Could not play {name} sound.', { name }));
    } catch (err) {
      if (!this.destroyed) {
        this.setError(t('Could not play {name} sound: {reason}', { name, reason: errorReason(err) }));
      }
    }
    return true;
  },
  async pickOutput(sender: Component) {
    const id = (sender['item'] as AudioOutput).id;
    this.setError('');
    try {
      const list = await setDefaultOutput(id);
      if (this.destroyed) return true;
      if (list.length) this.setOutputList(list);
      else this.setError(t('Could not switch output device.'));
    } catch (err) {
      if (!this.destroyed) {
        this.setError(t('Could not switch output device: {reason}', { reason: errorReason(err) }));
      }
    }
    return true;
  },
  async pickInput(sender: Component) {
    const id = (sender['item'] as AudioInput).id;
    this.setError('');
    try {
      const list = await setDefaultInput(id);
      if (this.destroyed) return true;
      if (list.length) this.setInputList(list);
      else this.setError(t('Could not switch input device.'));
    } catch (err) {
      if (!this.destroyed) {
        this.setError(t('Could not switch input device: {reason}', { reason: errorReason(err) }));
      }
    }
    return true;
  },

  draw() {
    const { noAudio, controls, slider, muteIcon, mute, level } = this.$;
    this.$.tone.setShowing(this.volume !== null);
    renderVolumeChannel(
      { empty: noAudio, group: controls, slider, muteIcon, muteBtn: mute, level },
      this.volume as number | null,
      this.muted as boolean,
      { activeIcon: 'Volume2', mutedIcon: 'VolumeX', muteLabel: 'Mute', unmuteLabel: 'Unmute' }
    );
  },

  drawInput() {
    const { noInputAudio, inputControls, inputSlider, inputMuteIcon, inputMute, inputLevel } = this.$;
    renderVolumeChannel(
      { empty: noInputAudio, group: inputControls, slider: inputSlider, muteIcon: inputMuteIcon, muteBtn: inputMute, level: inputLevel },
      this.inputVolume as number | null,
      this.inputMuted as boolean,
      {
        activeIcon: 'Mic',
        mutedIcon: 'MicOff',
        muteLabel: t('Mute microphone'),
        unmuteLabel: t('Unmute microphone'),
        extraAttrs: { 'data-input-mute': true },
      }
    );
  },
} satisfies CodeBehind);
