import { TILE_FILLS } from '@pyxis/app-sdk/marks';
import type { LucideIcon } from 'lucide-react';
import {
  TerminalGlyph, FilesGlyph, SettingsGlyph, NotesGlyph,
  ContactsGlyph, TasksGlyph, InstallerGlyph, SetupGlyph,
} from '@pyxis/app-sdk/glyphs';
import { getAppIcon, t } from '@pyxis/app-sdk';
import { VelaIcon } from '../components/VelaIcon';

/**
 * Presentation overlay for Pyxis's built-in apps.
 *
 * **This is no longer the app list.** Nova's registry is the source of truth
 * for which apps exist (`nova.List`, via `useApps()`); an app installed from
 * an `.ipk` has no entry here and must still appear in the launcher. What
 * this file supplies is the things Nova has no opinion about: which shell
 * glyph a built-in draws with, its accent colour, whether it is pinned, and
 * the window size it prefers on first open.
 *
 * So: every id here SHOULD be in Nova's list, but not every app in Nova's
 * list is here — and `useApps()` renders the ones that aren't with an icon
 * from the app's own manifest, falling back to a generic glyph. Adding an
 * app here does not make it exist; it only makes it prettier.
 *
 * Each app is an independent package under packages/apps/<id>/ (see
 * INTEGRATION_NOTES.md), loaded by URL — see `entryUrlFor`.
 */
export interface AppAccent {
  /** Matte tile fill shared by Bloom and the icon sent to Evo. */
  bg: string;
  iconColor: string;
  /**
   * The app's light, `#rrggbb`: what Evo's Lumen motion tints with (the
   * Droplet's orb) and the dock's landing ripple is drawn in. Sent to Evo
   * with each minimize target (overlay/useMinimizeTargets).
   */
  hue?: string;
}

export const APP_ACCENTS: Record<string, AppAccent> = {
  'org.pyxis.terminal': {
    bg: TILE_FILLS.terminal,
    hue: '#34d399',
    iconColor: '#34d399',
  },
  'org.pyxis.browser': {
    bg: TILE_FILLS.browser,
    hue: '#0284c7',
    iconColor: '#ffffff',
  },
  'org.pyxis.files': {
    bg: TILE_FILLS.files,
    hue: '#d97706',
    iconColor: '#ffffff',
  },
  'org.pyxis.notes': {
    bg: TILE_FILLS.notes,
    hue: '#eab308',
    iconColor: '#ffffff',
  },
  'org.pyxis.contacts': {
    bg: TILE_FILLS.contacts,
    hue: '#0d9488',
    iconColor: '#ffffff',
  },
  'org.pyxis.tasks': {
    bg: TILE_FILLS.tasks,
    hue: '#7c3aed',
    iconColor: '#ffffff',
  },
  'org.pyxis.settings': {
    bg: TILE_FILLS.settings,
    hue: '#64748b',
    iconColor: '#f8fafc',
  },
  'org.pyxis.installer': {
    bg: TILE_FILLS.installer,
    hue: '#ea580c',
    iconColor: '#ffffff',
  },
  'org.pyxis.setup': {
    bg: TILE_FILLS.setup,
    hue: '#4f46e5',
    iconColor: '#ffffff',
  },
};

const LEGACY_APP_ID_MAP: Record<string, string> = {
  bloom: 'org.pyxis.bloom',
  'bloom-overlay': 'org.pyxis.bloom-overlay',
  terminal: 'org.pyxis.terminal',
  browser: 'org.pyxis.browser',
  'browser-window': 'org.pyxis.browser',
  files: 'org.pyxis.files',
  notes: 'org.pyxis.notes',
  contacts: 'org.pyxis.contacts',
  tasks: 'org.pyxis.tasks',
  settings: 'org.pyxis.settings',
  installer: 'org.pyxis.installer',
};

export function canonicalAppId(id: string): string {
  return LEGACY_APP_ID_MAP[id] ?? id;
}

/** An app's Lumen hue (`AppAccent.hue`), or undefined for an app Bloom has no accent for. */
export function appHue(id: string, manifestAccent?: string | null): string | undefined {
  if (typeof manifestAccent === 'string' && /^#[0-9a-fA-F]{6}$/.test(manifestAccent)) {
    return manifestAccent.toLowerCase();
  }
  return APP_ACCENTS[canonicalAppId(id)]?.hue;
}

/** Match a 50% sRGB mix with slate, keeping even white accents legible
 * under a white glyph. Use a concrete colour for Evo's canvas as well as CSS. */
export function accentFromHex(hex: string): AppAccent {
  const hue = hex.toLowerCase();
  const channels = [0x20, 0x2a, 0x36].map((slate, i) => {
    const start = 1 + i * 2;
    const value = parseInt(hue.slice(start, start + 2), 16);
    return Math.round((value + slate) / 2).toString(16).padStart(2, '0');
  });
  return { bg: `#${channels.join('')}`, hue, iconColor: '#ffffff' };
}

export function getAppAccent(id: string, manifestAccent?: string | null): AppAccent {
  const builtin = APP_ACCENTS[canonicalAppId(id)];
  if (typeof manifestAccent === 'string' && /^#[0-9a-fA-F]{6}$/.test(manifestAccent)) {
    const lower = manifestAccent.toLowerCase();
    if (builtin && builtin.hue?.toLowerCase() === lower) return builtin;
    return accentFromHex(lower);
  }
  return (
    builtin ?? {
      // --mochi-hover is translucent in Remochi 0.5.1, so use opaque panel tokens for fallback icon tiles.
      bg: 'var(--mochi-panel-bg, #e2e8f0)',
      iconColor: 'var(--color-primary, #2f6fed)',
    }
  );
}

export interface PyxisAppDef {
  id: string;
  name: string;
  /** Built-in glyph. Third-party apps have none and use `iconUrl` instead. */
  icon?: LucideIcon;
  /**
   * Absolute URL of an image to draw instead of `icon` — how a third-party
   * app supplies its own artwork (`pyxis://<id>/icon.png`, derived from the
   * `icons` map in its manifest). Built-ins leave this unset and keep their
   * Lucide glyph, which stays crisp at every launcher size.
   */
  iconUrl?: string;
  /**
   * Vite dev-server port for this package (see its vite.config.ts). Used
   * only off-device; on device the app is served from its pyxis:// origin
   * and this is ignored. See `entryUrlFor`.
   */
  devPort?: number;
  /** Pinned to the launch bar. */
  pinned?: boolean;
  defaultSize: { width: number; height: number };
  category: 'system' | 'pim' | 'utility';
}

/** Default window size for an app with no entry in PYXIS_APPS. */
export const DEFAULT_APP_SIZE = { width: 820, height: 560 } as const;

/**
 * True when the shell is running as a real pyxis:// app rather than off a
 * dev server. Bloom itself is staged at `pyxis://bloom/index.html`
 * (create-rootfs.sh's stage_bloom_app), so its own protocol is the honest
 * discriminator — more so than import.meta.env.DEV, which is a build-time
 * flag and would be wrong for a dev build run on device.
 */
export function isPyxisOrigin(): boolean {
  return typeof window !== 'undefined' && window.location.protocol === 'pyxis:';
}

/**
 * Where to load an app's document from.
 *
 * On device this is the app's own pyxis:// origin — a real, isolated,
 * secure-context origin per app, which is the whole point of the scheme.
 * Off device there is no pyxis:// handler, so built-ins fall back to their
 * package's dev server. A third-party app has no dev server at all, so it
 * returns null off-device and the caller renders a "not available in dev"
 * placeholder rather than an iframe pointed at nothing.
 *
 * `entry` comes from Nova (`NovaAppInfo.entry`, webroot-relative) and
 * defaults to index.html, matching nova.rs's `default_entry`.
 */
export function entryUrlFor(appId: string, entry = 'index.html'): string | null {
  if (isPyxisOrigin()) {
    return `pyxis://${appId}/${entry.replace(/^\/+/, '')}`;
  }
  const dev = appById(appId)?.devPort;
  return dev ? `http://localhost:${dev}/${entry.replace(/^\/+/, '')}` : null;
}

export const PYXIS_APPS: PyxisAppDef[] = [
  {
    id: 'org.pyxis.terminal',
    name: 'Terminal',
    icon: TerminalGlyph,
    devPort: 5180,
    pinned: true,
    defaultSize: { width: 760, height: 460 },
    category: 'system',
  },
  {
    id: 'org.pyxis.browser',
    name: 'Vela',
    icon: VelaIcon,
    devPort: 5181,
    pinned: true,
    defaultSize: { width: 960, height: 640 },
    category: 'system',
  },
  {
    id: 'org.pyxis.files',
    name: 'Files',
    icon: FilesGlyph,
    devPort: 5182,
    pinned: true,
    defaultSize: { width: 720, height: 500 },
    category: 'system',
  },
  {
    id: 'org.pyxis.notes',
    name: 'Notes',
    icon: NotesGlyph,
    devPort: 5183,
    pinned: true,
    defaultSize: { width: 860, height: 560 },
    category: 'pim',
  },
  {
    id: 'org.pyxis.contacts',
    name: 'Contacts',
    icon: ContactsGlyph,
    devPort: 5184,
    defaultSize: { width: 860, height: 560 },
    category: 'pim',
  },
  {
    id: 'org.pyxis.tasks',
    name: 'Tasks',
    icon: TasksGlyph,
    devPort: 5185,
    defaultSize: { width: 640, height: 560 },
    category: 'pim',
  },
  {
    id: 'org.pyxis.settings',
    name: 'Settings',
    icon: SettingsGlyph,
    devPort: 5186,
    defaultSize: { width: 820, height: 580 },
    category: 'system',
  },
  {
    id: 'org.pyxis.installer',
    name: t('App Installer'),
    icon: InstallerGlyph,
    devPort: 5187,
    defaultSize: { width: 680, height: 520 },
    category: 'system',
  },
  {
    // Setup is an app only while there is something to set up (see setup/setupMode.ts, which
    // decides whether it is listed and pinned); it opens maximized (its manifest).
    id: 'org.pyxis.setup',
    name: t('Install Pyxis'),
    icon: SetupGlyph,
    devPort: 5188,
    defaultSize: { width: 1000, height: 680 },
    category: 'system',
  },
];

export function appById(id: string): PyxisAppDef | undefined {
  const canonical = canonicalAppId(id);
  return PYXIS_APPS.find((a) => a.id === canonical);
}

const resolvedIconCache = new Map<string, string>();
const iconInFlight = new Map<string, Promise<string | null>>();

function iconCacheKey(appId: string, iconUrl?: string | null): string {
  return `${appId}|${iconUrl ?? ''}`;
}

/** Extract the app id host from a `pyxis://<appId>/...` icon URL, if any. */
export function pyxisAppIdFromUrl(url?: string | null): string | undefined {
  if (!url || !url.startsWith('pyxis://')) return undefined;
  try {
    return new URL(url).host || undefined;
  } catch {
    return undefined;
  }
}

/**
 * True when `url` is a `pyxis://` icon URL from another origin (Gecko blocks
 * cross-origin `pyxis://<third-party>/...` reads in `<img>` and `<canvas>`).
 */
export function isCrossOriginPyxisUrl(url?: string | null): boolean {
  const host = pyxisAppIdFromUrl(url);
  if (!host) return false;
  if (typeof window !== 'undefined' && window.location.protocol === 'pyxis:') {
    return host !== window.location.host;
  }
  return true;
}

export function getCachedAppIcon(appId: string, iconUrl?: string | null): string | undefined {
  if (!appId) return undefined;
  return resolvedIconCache.get(iconCacheKey(appId, iconUrl));
}

/**
 * Resolve an app's icon via `nova.GetAppIcon` (`fetcher`) and cache non-empty
 * data URLs once without permanently caching transient failures or `null`.
 */
export async function resolveAppIcon(
  appId: string,
  iconUrl?: string | null,
  fetcher: (id: string) => Promise<string | null> = getAppIcon
): Promise<string | null> {
  if (!appId) return null;
  const key = iconCacheKey(appId, iconUrl);
  const cached = resolvedIconCache.get(key);
  if (cached) return cached;
  const pending = iconInFlight.get(key);
  if (pending) return pending;

  const promise = Promise.resolve()
    .then(() => fetcher(appId))
    .then((result) => {
      const trimmed = typeof result === 'string' ? result.trim() : '';
      if (trimmed) {
        resolvedIconCache.set(key, trimmed);
        return trimmed;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      iconInFlight.delete(key);
    });

  iconInFlight.set(key, promise);
  return promise;
}

export function __resetAppIconCache() {
  resolvedIconCache.clear();
  iconInFlight.clear();
}
