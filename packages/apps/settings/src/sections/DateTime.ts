
import type { Component } from '@duyojs/duyo';
import { SETTING_KEYS, formatClockTime, setSetting, type ClockState, type DeviceLocation, t } from '@pyxis/app-sdk';
import { bindClock, bindSetting, view } from '@pyxis/app-sdk/duyo';
import { present } from '../parts/present';
import { bindLocation } from '../bindLocation';
import { geoOf } from '../sunInfo';
import { formatOffset, splitZoneId } from '../timezones';
import '../parts/DrillRow';
import './TimeZone';
import './Location';
import spec from './DateTime.view.json';
import type { CodeBehind } from './DateTime.view.gen';

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Date & Time: the clock (with the 24-hour switch), the time zone picker and the location.
 * The clock is the SDK's one-per-document loop, so it ticks on Echo's minute and follows a zone
 * change made here at once. The zone and the location open beside it, as their own kinds.
 */
export default view(spec, {
  create() {
    this.inherited();
    bindClock(this, 'clock');
    bindLocation(this, 'location');
    bindSetting<boolean>(this, SETTING_KEYS.clock24h, 'hour24', false, (raw) => (typeof raw === 'boolean' ? raw : undefined));
    this.draw();
  },

  openDrill(sender: Component) {
    this.doDrill({ drill: sender['drill'] });
    return true;
  },
  drillChanged() {
    this.$.zone.setOpen(this.drill === 'timezone');
    this.$.place.setOpen(this.drill === 'location');
  },
  locationChanged() {
    this.draw();
  },
  clockChanged() {
    this.draw();
  },
  hour24Changed() {
    this.draw();
  },
  clockErrorChanged() {
    this.draw();
  },

  toggled(_sender, event) {
    this.setClockError('');
    const value = Boolean(event['value']);
    setSetting(SETTING_KEYS.clock24h, value).catch((err: unknown) => {
      if (this.destroyed) return;
      this.setClockError(t('Could not save: {reason}', { reason: message(err) }));
      // A refused change leaves the switch where the stored value is (remochi 0.4's Toggle is controlled).
      this.$.toggle.setValue(this.hour24);
    });
    return true;
  },

  draw() {
    const clock = this.clock as ClockState | null;
    const hour24 = this.hour24 as boolean;
    const { time, dateText, zoneText, offsetText, unsynced, toggle, error } = this.$;
    if (clock) {
      const date = new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(clock.year, clock.month - 1, clock.day)));
      time.setContent(formatClockTime(clock, hour24));
      dateText.setContent(date);
      zoneText.setContent(clock.timezone);
      offsetText.setContent(
        clock.abbreviation
          ? ` (${clock.abbreviation}, ${formatOffset(clock.utcOffsetMinutes)})`
          : ` (${formatOffset(clock.utcOffsetMinutes)})`
      );
      unsynced.setShowing(!clock.synced);
      const location = this.location as DeviceLocation | null;
      const geo = geoOf(location);
      this.$.zone.setCaption(splitZoneId(clock.timezone).city);
      this.$.zone.setValue(formatOffset(clock.utcOffsetMinutes));
      this.$.place.setCaption(
        location?.source === 'manual' && location.label ? location.label : geo ? t('From the time zone') : t('Not set')
      );
    }
    toggle.setValue(hour24);
    error.setContent(this.clockError);
    present(error, this.clockError !== '', { role: 'alert' });
  },
} satisfies CodeBehind);
