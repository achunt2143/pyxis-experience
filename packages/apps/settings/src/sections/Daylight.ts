import { t } from '@pyxis/app-sdk';
import { view } from '@pyxis/app-sdk/duyo';
import { formatMinutes } from '../sunInfo';
import '../islands';
import spec from './Daylight.view.json';
import type { CodeBehind } from './Daylight.view.gen';

/**
 * The Daylight wallpaper's controls: the preview scrubber, what the sun is doing today and what
 * the desktop shows, and Follow the day / Pin this time. Everything is pushed in by the
 * Appearance section; presses go out as `onScrub {minutes}` (null = back), `onFollow`, `onPin`.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.draw();
  },
  shownMinutesChanged() {
    this.draw();
  },
  scrubbingChanged() {
    this.draw();
  },
  pinnedChanged() {
    this.draw();
  },
  hour24Changed() {
    this.draw();
  },
  nowMinutesChanged() {
    this.draw();
  },
  nowPhaseChanged() {
    this.draw();
  },
  pinnedPhaseChanged() {
    this.draw();
  },
  sunTextChanged() {
    this.draw();
  },
  fixedDayChanged() {
    this.draw();
  },

  scrubbed(_sender, event) {
    this.doScrub({ minutes: event['minutes'] });
    return true;
  },
  followTap() {
    this.doFollow();
    return true;
  },
  pinTap() {
    this.doPin();
    return true;
  },

  draw() {
    const shown = this.shownMinutes as number;
    const pinned = this.pinned as number | null;
    const hour24 = this.hour24 as boolean;
    const fmt = (m: number) => formatMinutes(m, hour24);
    const { scrubber, sun, desktop, follow, pin } = this.$;

    scrubber.setShownMinutes(shown);
    scrubber.setScrubbing(this.scrubbing);
    scrubber.setPinned(pinned);
    scrubber.setHour24(hour24);

    sun.setContent(this.fixedDay ? t('{times} (fixed day)', { times: this.sunText as string }) : this.sunText);
    desktop.setContent(
      pinned === null
        ? t('Now {time}, {phase}', { time: fmt(this.nowMinutes), phase: this.nowPhase })
        : t('Pinned at {time}, {phase}', { time: fmt(pinned), phase: this.pinnedPhase })
    );

    // A different preview can be pinned even if we were already in pinned mode.
    follow.setChecked(pinned === null && !this.scrubbing);
    pin.setChecked(pinned !== null && (!this.scrubbing || Math.round(shown) === pinned));
    this.$.pinHint.setContent(
      pinned === null
        ? t('Always show {time}', { time: fmt(shown) })
        : this.scrubbing && Math.round(shown) !== pinned
          ? t('Always {time}; pin {shown} instead', { time: fmt(pinned), shown: fmt(shown) })
          : t('Always {time} ({phase})', { time: fmt(pinned), phase: this.pinnedPhase })
    );
  },
} satisfies CodeBehind);
