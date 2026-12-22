import { Bell, Package, type LucideIcon } from 'lucide-react';
import { waterdrop } from '@pyxis/app-sdk';
import { useApps, type DesktopApp } from '../hooks/useApps';
import { appHue, canonicalAppId, getAppAccent } from '../apps/registry';
import { AppIcon } from './AppIcon';
import { VelaIcon } from './VelaIcon';

/**
 * An app as the drawer draws it: its glyph on a waterdrop filled with its
 * accent. No app (a notification a daemon or echo-cli raised) or an app
 * Bloom has no accent for gets a quiet tile in its parent's ink, so it
 * never borrows another app's colour. `critical` draws it in the spinner's
 * red whatever the app.
 *
 * Self-contained (it reads the app list itself), so toasts, the
 * notification centre, search results and the launch bar's dashboard chips
 * can all use it, and the Duyo port can wrap it as it is.
 */
export function AppDropIcon({
  appId,
  size = 32,
  critical = false,
  fallback = Package,
}: {
  appId?: string | null;
  size?: number;
  critical?: boolean;
  /** Glyph for no app, or an app with no icon of its own. */
  fallback?: LucideIcon;
}) {
  const { apps } = useApps();
  const canonicalId = appId ? canonicalAppId(appId) : appId;
  const app = appId
    ? apps.find((a) => a.id === appId) ?? apps.find((a) => a.id === canonicalId)
    : undefined;
  return <AppTile app={app} appId={appId} size={size} critical={critical} fallback={fallback} />;
}

/** A single optical scale for drawer, rail, search, cards and notifications. */
export function AppTile({ app, appId = app?.id, size, critical, fallback = Package, children }: {
  app?: DesktopApp;
  appId?: string | null;
  size: number;
  critical?: boolean;
  fallback?: LucideIcon;
  children?: React.ReactNode;
}) {
  const canonicalId = appId ? canonicalAppId(appId) : undefined;
  const rawAccent = app?.accent ?? (canonicalId ? appHue(canonicalId) : undefined);
  const accent = canonicalId && (rawAccent || app) ? getAppAccent(canonicalId, rawAccent) : null;
  const glyph = Math.round(size * (size < 28 ? 0.66 : 0.59));

  const fill = critical
    ? { background: 'var(--px-spinner-red)', color: '#fff', boxShadow: 'inset 0 0 0 1px var(--px-spinner-red-outline)' }
    : accent
      ? {
          background: accent.bg,
          color: accent.iconColor,
          boxShadow: 'var(--px-tile-shadow)',
        }
      : {
          background: 'color-mix(in srgb, currentColor 10%, transparent)',
          color: 'inherit',
          boxShadow: 'inset 0 0 0 1px color-mix(in srgb, currentColor 12%, transparent)',
        };

  return (
    <div
      aria-hidden="true"
      data-app-drop={canonicalId ?? ''}
      style={{
        position: 'relative',
        width: size,
        height: size,
        borderRadius: waterdrop(size),
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        ...fill,
      }}
    >
      {critical ? (
        <Bell size={glyph} />
      ) : (
        <AppIcon
          app={app}
          size={glyph}
          fallback={canonicalId === 'org.pyxis.browser' ? VelaIcon : fallback}
        />
      )}
      {children}
    </div>
  );
}

export default AppDropIcon;
