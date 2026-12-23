import { WALLPAPERS, formatClockTime, t, type AnimationMode, type BatteryStatus, type ClockState, type NetworkStatus, type SessionState, type ThemePreference, type UpdateState, type VolumeState } from '@pyxis/app-sdk';
import {
  AccessGlyph as Accessibility, ClockGlyph as Clock, SystemGlyph as Cpu, InfoGlyph as Info,
  AppearanceGlyph as Palette, UpdatesGlyph as RefreshCw, PersonGlyph as UserRound,
  SoundGlyph as Volume2, WifiGlyph as Wifi,
} from '@pyxis/app-sdk/glyphs';
import type { SystemInfo } from './about';
import { splitZoneId } from './timezones';

const RAIL_INK = 'var(--mochi-text-muted)';
const RAIL_SURFACE = 'var(--mochi-hover)';

/** The rail's sections, in order. `icon` is the shared Pyxis glyph (for the rail's React glyph), `iconName` its name for pyxis.Icon. */
export const SECTIONS = [
  { id: 'appearance', label: t('Appearance'), caption: t('Theme, bar and wallpaper'), icon: Palette, iconName: 'Palette', color: RAIL_INK, bg: RAIL_SURFACE, kind: 'Settings.Appearance' },
  { id: 'sound', label: t('Sound'), caption: t('Devices and alerts'), icon: Volume2, iconName: 'Volume2', color: RAIL_INK, bg: RAIL_SURFACE, kind: 'Settings.Sound' },
  { id: 'accessibility', label: t('Accessibility'), caption: t('Motion, contrast, input'), icon: Accessibility, iconName: 'Accessibility', color: RAIL_INK, bg: RAIL_SURFACE, kind: 'Settings.Accessibility' },
  { id: 'network', label: t('Network'), caption: t('Wi-Fi and connections'), icon: Wifi, iconName: 'Wifi', color: RAIL_INK, bg: RAIL_SURFACE, kind: 'Settings.Network' },
  { id: 'datetime', label: t('Date & Time'), caption: t('Clock, date, time zone'), icon: Clock, iconName: 'Clock', color: RAIL_INK, bg: RAIL_SURFACE, kind: 'Settings.DateTime' },
  { id: 'users', label: t('Users & Lock'), caption: t('Accounts and sign-in'), icon: UserRound, iconName: 'UserRound', color: RAIL_INK, bg: RAIL_SURFACE, kind: 'Settings.Users' },
  { id: 'system', label: t('System'), caption: t('Power and device state'), icon: Cpu, iconName: 'Cpu', color: RAIL_INK, bg: RAIL_SURFACE, kind: 'Settings.System' },
  { id: 'updates', label: t('Updates'), caption: t('Channel and history'), icon: RefreshCw, iconName: 'RefreshCw', color: RAIL_INK, bg: RAIL_SURFACE, kind: 'Settings.Updates' },
  { id: 'about', label: t('About'), caption: t('Pyxis version and details'), icon: Info, iconName: 'Info', color: RAIL_INK, bg: RAIL_SURFACE, kind: 'Settings.About' },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];
export type SectionDef = (typeof SECTIONS)[number];

export const isSectionId = (value: unknown): value is SectionId => SECTIONS.some((s) => s.id === value);

/** "Pyxis 0.1.0", from `system.getInfo`'s os version when it has one. `info` is undefined while asking, null when the system service didn't answer. */
export function footerText(info: SystemInfo | null | undefined): string {
  const version = info?.os?.version?.trim();
  return version && !/^unknown$/i.test(version) ? t('Pyxis OS {version}', { version }) : t('Pyxis OS');
}

/** The panes a section's rows open beside it. One at a time; none opens another. */
export const DRILLS = {
  timezone: { label: t('Time Zone'), caption: t('Sets the clock at once'), kind: 'Settings.TimeZone' },
  location: { label: t('Location'), caption: t('Nothing leaves this device'), kind: 'Settings.Location' },
  profile: { label: t('Profile'), caption: t('Your name and accent'), kind: 'Settings.UserProfile' },
  password: { label: t('Password'), caption: t('For the lock screen and root access'), kind: 'Settings.UserPassword' },
  person: { label: t('Person'), caption: t('On this device'), kind: 'Settings.Person' },
  addPerson: { label: t('Add a Person'), caption: t('Someone else who uses this device'), kind: 'Settings.AddPerson' },
  displays: { label: t('Displays'), caption: t('Resolution, scale and position'), kind: 'Settings.Displays' },
  access: { label: t('System Access'), caption: t('Who can change system files'), kind: 'Settings.Access' },
  permissions: { label: t('App Permissions'), caption: t('What each app may use'), kind: 'Settings.Permissions' },
  services: { label: t('Services'), caption: t('What Pyxis is running'), kind: 'Settings.Services' },
} as const;

export type DrillId = keyof typeof DRILLS;

/** What the device says now, as the rail shows it. A part not answered yet is undefined. */
export interface RailState {
  theme?: ThemePreference;
  wallpaper?: string;
  volume?: VolumeState | null;
  output?: string;
  animations?: AnimationMode;
  textScale?: number;
  network?: NetworkStatus | null;
  clock?: ClockState | null;
  hour24?: boolean;
  session?: SessionState | null;
  /** Minutes; null is never. */
  lockAfter?: number | null;
  battery?: BatteryStatus | null;
  update?: UpdateState | null;
  hostname?: string | null;
  /** Apps that can change system files right now. */
  access?: number;
}

/** A row's second line: how the section stands now, or what is in it until that is known. */
export function railCaption(section: SectionDef, s: RailState): string {
  const join = (...parts: (string | undefined | null | false)[]) => parts.filter(Boolean).join(' · ') || section.caption;
  switch (section.id) {
    case 'appearance':
      if (!s.theme) return section.caption;
      return join(
        s.theme === 'light' ? t('Light') : s.theme === 'dark' ? t('Dark') : t('Auto'),
        WALLPAPERS.find((w) => w.id === s.wallpaper)?.name
      );
    case 'sound':
      if (!s.volume) return section.caption;
      return join(s.volume.muted ? t('Muted') : `${s.volume.volume}%`, s.output);
    case 'accessibility':
      if (!s.animations || !s.textScale) return section.caption;
      return join(
        s.animations === 'full' ? t('Animations full') : s.animations === 'reduced' ? t('Animations reduced') : t('Animations off'),
        t('text {percent}%', { percent: s.textScale })
      );
    case 'network':
      if (!s.network) return section.caption;
      if (!s.network.connected) return t('Not connected');
      return s.network.ssid ? t('Connected to {ssid}', { ssid: s.network.ssid }) : t('Connected');
    case 'datetime':
      if (!s.clock) return section.caption;
      return join(formatClockTime(s.clock, !!s.hour24), splitZoneId(s.clock.timezone).city);
    case 'users':
      if (!s.session) return section.caption;
      return join(
        s.session.display_name || s.session.user,
        s.lockAfter === undefined
          ? null
          : s.lockAfter === null
            ? t('never locks')
            : t('locks after {minutes} min', { minutes: s.lockAfter })
      );
    case 'system':
      if (!s.battery) return section.caption;
      return s.battery.present && typeof s.battery.level === 'number'
        ? join(s.battery.charging ? t('Charging') : t('On battery'), `${s.battery.level}%`)
        : t('Plugged in');
    case 'updates':
      if (!s.update) return section.caption;
      if (s.update.state === 'ready') return t('Restart to finish');
      if (s.update.state === 'idle') {
        return s.update.available ? t('{version} is ready to download', { version: s.update.available.version }) : t('Up to date');
      }
      return section.caption;
    case 'about':
      return s.hostname || section.caption;
  }
}

/** What waits on the user: where it is, and the words on its edge. */
export interface Waiting {
  section: SectionId;
  drill?: DrillId;
  /** Read out: "Open System Access". */
  name: string;
  /** On the sliver, where about eight letters fit. */
  word: string;
}

/** The most pressing thing waiting, unless it is in the section that is open. */
export function waitingOn(s: RailState, open: SectionId): Waiting | null {
  const all: (Waiting | false)[] = [
    !!s.access && { section: 'system', drill: 'access', name: t('System Access, open now'), word: t('Access') },
    s.network?.connected === false && { section: 'network', name: t('Network, not connected'), word: t('Network') },
    s.session?.has_password === false && { section: 'users', drill: 'password', name: t('Password, none set'), word: t('Password') },
  ];
  return all.find((w): w is Waiting => !!w && w.section !== open) ?? null;
}
