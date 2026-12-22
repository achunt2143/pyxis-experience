import { t } from '@pyxis/app-sdk';
import {
  AccessGlyph as Accessibility, ClockGlyph as Clock, SystemGlyph as Cpu, InfoGlyph as Info,
  AppearanceGlyph as Palette, UpdatesGlyph as RefreshCw, PersonGlyph as UserRound,
  SoundGlyph as Volume2, WifiGlyph as Wifi,
} from '@pyxis/app-sdk/glyphs';
import type { SystemInfo } from './about';

const RAIL_INK = 'var(--mochi-text-muted)';
const RAIL_SURFACE = 'var(--mochi-hover)';

/** The rail's sections, in order. `icon` is the shared Pyxis glyph (for the rail's React glyph), `iconName` its name for pyxis.Icon. */
export const SECTIONS = [
  { id: 'appearance', label: t('Appearance'), caption: t('Theme, bar and wallpaper'), icon: Palette, iconName: 'Palette', color: RAIL_INK, bg: RAIL_SURFACE, kind: 'Settings.Appearance' },
  { id: 'sound', label: t('Sound'), caption: t('Devices and alerts'), icon: Volume2, iconName: 'Volume2', color: RAIL_INK, bg: RAIL_SURFACE, kind: 'Settings.Sound' },
  { id: 'accessibility', label: t('Accessibility'), caption: t('Motion, contrast, input'), icon: Accessibility, iconName: 'Accessibility', color: RAIL_INK, bg: RAIL_SURFACE, kind: 'Settings.Accessibility' },
  { id: 'network', label: t('Network'), caption: 'Wi-Fi and connections', icon: Wifi, iconName: 'Wifi', color: RAIL_INK, bg: RAIL_SURFACE, kind: 'Settings.Network' },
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
