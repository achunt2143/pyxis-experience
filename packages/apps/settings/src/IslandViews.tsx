// Settings' adapted React islands: what draws a canvas (the SDK's DynamicWallpaper), a native
// range input that pyxis.Control cannot configure (no min/max/step), and the long time-zone
// list (hundreds of rows; a Duyo row is several nodes and every change re-renders every node).
import { Fragment, useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import {
  Badge,
  Button,
  Radio,
  Dropdown,
  Input,
  Item,
  NumberInput,
  ProgressBar,
  Slider,
  Toggle,
  WordDivider,
} from 'remochi';
import {
  DynamicWallpaper,
  EVO_IFACE,
  SETTING_KEYS,
  WALLPAPERS,
  connectWifi,
  disconnectWifi,
  echoClient,
  getAppPermissions,
  batterySource,
  getBatteryStatus,
  onBatteryChanged,
  onNetworkChanged,
  getNetworkDetails,
  getNetworkInterfaces,
  getScreenBrightness,
  getSetting,
  getStorageInfo,
  installErrorText,
  listSystemServices,
  onSettingChange,
  revokePrivilege,
  scanWifi,
  setAppPermission,
  setInterfaceEnabled,
  setNetworkDns,
  setScreenBrightness,
  setSetting,
  setSystemHostname,
  usePrivilegeState,
  useSetting,
  asBoolean,
  type AppPermissionInfo,
  type BatteryStatus,
  type NetworkInterfaceInfo,
  type StoragePartition,
  type SystemServiceStatus,
  type WallpaperMotion,
  type WifiNetworkInfo,
  t,
  tn,
} from '@pyxis/app-sdk';
import { formatBytes } from './about';
import { validateDnsInput, validateHostname } from './networkValidation';
import { formatMinutes } from './sunInfo';
import { zoneDetail, type ZoneOption } from './timezones';

/** An error in words, where it happened. */
function AlertBanner({ message, dataAttr }: { message: string; dataAttr: string }) {
  if (!message) return null;
  return (
    <div role="alert" {...{ [dataAttr]: true }} className="st-error">
      {message}
    </div>
  );
}

/** What Settings.Groupbox is, for an island: rows under Remochi's Label. */
function Group({ title, children, ...rest }: { title?: string; children: ReactNode } & Record<string, unknown>) {
  return (
    <section className="st-groupbox" {...(title ? { 'aria-label': title } : {})} {...rest}>
      {title && <h2 className="mochi-label">{title}</h2>}
      {children}
    </section>
  );
}

/** A setting on a line: its name, a line under that, and the control. */
function Setting({ title, caption, children, ...rest }: { title: string; caption?: string; children?: ReactNode } & Record<string, unknown>) {
  return (
    <div className="st-set" {...rest}>
      <span className="px-row-text">
        <span className="px-row-title">{title}</span>
        {caption && <span className="px-row-caption px-two-lines">{caption}</span>}
      </span>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Wallpaper thumbnails

interface GridProps {
  wallpaper: string;
  motion: WallpaperMotion;
  pinned: number | null;
  onPick: (id: string) => void;
}

export function WallpaperGrid({ wallpaper, motion, pinned, onPick }: GridProps) {
  return (
    <div role="radiogroup" aria-label={t('Wallpaper')} className="st-wallpapers">
      {WALLPAPERS.map((wp) => (
        <div key={wp.id} className="st-wallpaper-option">
          <Radio
            name="settings-wallpaper"
            value={wp.id}
            checked={wallpaper === wp.id}
            className="st-wallpaper-tile"
            data-wallpaper={wp.id}
            onChange={() => onPick(wp.id)}
          >
            <span className="st-sample-name">{wp.name}</span>
          </Radio>
          {/* The label fills the tile beneath the decorative preview. Only the large preview needs WebGL. */}
          <div aria-hidden="true" className="st-sample" style={{ background: wp.css }}>
            <DynamicWallpaper
              wallpaper={wp.id}
              preview
              backend="css"
              motion={motion}
              time={wp.kind === 'daylight' ? (pinned ?? undefined) : undefined}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The large preview

interface PreviewProps {
  wallpaper: string;
  motion: WallpaperMotion;
  time: number | null;
  label: string;
  pill: string;
}

export function WallpaperPreview({ wallpaper, motion, time, label, pill }: PreviewProps) {
  const selected = WALLPAPERS.find((w) => w.id === wallpaper) ?? WALLPAPERS[0];
  return (
    <div
      data-wallpaper-preview={selected.id}
      aria-label={label}
      role="img"
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: '16 / 9',
        maxHeight: '236px',
        borderRadius: 'var(--px-corner)',
        overflow: 'hidden',
        background: selected.css,
      }}
    >
      <DynamicWallpaper wallpaper={selected.id} preview backend="webgl" motion={motion} time={time ?? undefined} />
      {pill && (
        <Badge
          data-daylight-phase=""
          content={pill}
          background="rgba(15, 23, 42, 0.55)"
          color="#fff"
          style={{
            position: 'absolute',
            left: '12px',
            bottom: '12px',
            backdropFilter: 'blur(6px)',
            borderRadius: '999px',
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The time-of-day scrubber

interface ScrubberProps {
  shownMinutes: number;
  scrubbing: boolean;
  pinned: number | null;
  hour24: boolean;
  onScrub: (minutes: number | null) => void;
}

export function Scrubber({ shownMinutes, scrubbing, pinned, hour24, onScrub }: ScrubberProps) {
  const snapped = Math.min(1435, Math.round(shownMinutes / 5) * 5);
  return (
    <div className="st-scrubber">
      <div className="st-slider">
        <Slider
          width="100%"
          min={0}
          max={1435}
          step={5}
          value={snapped}
          aria-label={t('Preview time of day')}
          aria-valuetext={formatMinutes(shownMinutes, hour24)}
          data-daylight-scrubber=""
          onChange={(next) => onScrub(next)}
        />
      </div>
      <Button
        data-daylight-scrub-reset=""
        disabled={!scrubbing}
        onClick={() => onScrub(null)}
      >
        {pinned === null ? t('Back to now') : t('Back to pinned')}
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The time-zone list

interface ZoneListProps {
  results: ZoneOption[];
  /** The list hasn't arrived. */
  loading: boolean;
  /** What to say when `results` is empty. */
  emptyText: string;
  /** Group by region (no query). */
  grouped: boolean;
  currentZone: string;
  pending: string | null;
  onChoose: (id: string) => void;
}

export function ZoneList({ results, loading, emptyText, grouped, currentZone, pending, onChoose }: ZoneListProps) {
  return (
    <div
      id="timezone-list"
      role="listbox"
      aria-label={t('Time zones')}
      data-timezone-list
      className="st-zone-list"
    >
      {loading && <div className="px-pane-text">{t('Loading time zones…')}</div>}
      {!loading && results.length === 0 && <div className="px-pane-text">{emptyText}</div>}
      {results.map((option, index) => {
        const isCurrent = option.id === currentZone;
        const heading = grouped && option.region !== results[index - 1]?.region ? option.region : null;
        return (
          <Fragment key={option.id}>
            {heading && (
              <div role="presentation" className="px-divider">
                <WordDivider content={heading} />
              </div>
            )}
            <Item
              variant="plain"
              hoverable
              className={`px-row${isCurrent ? ' on' : ''}`}
              disabled={pending !== null}
              role="option"
              selected={isCurrent}
              data-timezone={option.id}
              onClick={() => onChoose(option.id)}
            >
              <span className="px-row-text">
                <span className="px-row-title">{option.city}</span>
                <span className="px-row-caption">{zoneDetail(option)}</span>
              </span>
              {(pending === option.id || isCurrent) && (
                <span className="px-row-state">{pending === option.id ? t('Setting…') : t('Current')}</span>
              )}
            </Item>
          </Fragment>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Who can change system files now, and who did lately (System → System Access)

function formatRemainingTime(secs: number): string {
  const clamped = Math.max(0, Math.floor(secs));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return t('{time} left', { time: `${m}:${String(s).padStart(2, '0')}` });
}

export function PrivilegedAccessCard() {
  // Status only: the prompts are the shell's (and their signal is refused to apps).
  const state = usePrivilegeState(undefined, { prompts: false });
  const [revoking, setRevoking] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const handleRevoke = async (appId: string) => {
    setRevoking(appId);
    setErrorMsg('');
    try {
      const ok = await revokePrivilege(appId);
      if (!ok) {
        setErrorMsg(t('Could not lock {appId}.', { appId }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Could not lock {appId}.', { appId }));
    } finally {
      setRevoking((prev) => (prev === appId ? null : prev));
    }
  };

  const recentAudit = (state.audit ?? []).slice(0, 5);

  return (
    <div data-privilege-card="">
      <AlertBanner message={errorMsg} dataAttr="data-privilege-error" />
      <Group title={t('Open now')}>
        {!state.active || state.grants.length === 0 ? (
          <Setting data-privilege-status="locked" title={t('System files')} caption={t('No app can change them. One that needs to will ask for your password.')}>
            <span className="px-row-state">{t('Locked')}</span>
          </Setting>
        ) : (
          state.grants.map((g) => (
            <Setting key={g.appId} data-privilege-grant={g.appId} title={g.appName || g.appId}
              caption={`${g.reason || t('System access')} · ${formatRemainingTime(g.remainingSecs)}`}>
              <Button data-privilege-revoke={g.appId} disabled={revoking === g.appId} onClick={() => void handleRevoke(g.appId)}>
                {revoking === g.appId ? t('Locking…') : t('Lock')}
              </Button>
            </Setting>
          ))
        )}
      </Group>
      {recentAudit.length > 0 && (
        <Group title={t('Recent activity')} data-privilege-audit="">
          {recentAudit.map((entry) => (
            <Setting key={entry.id} title={entry.appId} caption={entry.action + (entry.reason ? ` (${entry.reason})` : '')} />
          ))}
        </Group>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// What each app may use, and taking it away (System → App Permissions)

export function AppPermissionsCard() {
  const [apps, setApps] = useState<AppPermissionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [revertTicks, setRevertTicks] = useState<Record<string, number>>({});

  useEffect(() => {
    let mounted = true;
    void getAppPermissions()
      .then((list) => {
        if (!mounted) return;
        setApps(list.filter((entry) => entry.declared.length > 0));
      })
      .catch((err) => {
        if (!mounted) return;
        setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Could not load app permissions.'));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleToggle = async (app: AppPermissionInfo, perm: string) => {
    const key = `${app.id}:${perm}`;
    const isGranted = app.effective.includes(perm);
    setBusyKey(key);
    setErrorMsg('');
    try {
      const updated = await setAppPermission(app.id, perm, !isGranted);
      if (updated) {
        setApps((prev) => prev.map((entry) => (entry.id === app.id ? updated : entry)));
      } else {
        setRevertTicks((prev) => ({ ...prev, [key]: (prev[key] ?? 0) + 1 }));
        setErrorMsg(t(isGranted ? 'Could not take {permission} away from {app}.' : 'Could not give {permission} to {app}.', { permission: perm, app: app.name || app.id }));
      }
    } catch (err) {
      setRevertTicks((prev) => ({ ...prev, [key]: (prev[key] ?? 0) + 1 }));
      setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Could not change {permission} for {app}.', { permission: perm, app: app.name || app.id }));
    } finally {
      setBusyKey((prev) => (prev === key ? null : prev));
    }
  };

  return (
    <div data-app-permissions-card="">
      <AlertBanner message={errorMsg} dataAttr="data-app-permissions-error" />
      {loading && <div className="px-pane-text">{t('Loading…')}</div>}
      {!loading && !errorMsg && apps.length === 0 && <div className="px-pane-text">{t('No app has asked for anything.')}</div>}
      {apps.map((app) => (
        <Group key={app.id} title={app.name || app.id} data-app-permission-row={app.id}>
          {app.declared.map((perm) => {
            const granted = app.effective.includes(perm);
            const key = `${app.id}:${perm}`;
            return (
              <Setting key={perm} title={perm}>
                <Toggle
                  key={`${key}:${revertTicks[key] ?? 0}`}
                  value={granted}
                  checked={granted}
                  onContent={t('On')}
                  offContent={t('Off')}
                  disabled={busyKey === key}
                  data-permission-toggle={key}
                  aria-label={t('{permission} for {app}', { permission: perm, app: app.name || app.id })}
                  onChange={() => void handleToggle(app, perm)}
                />
              </Setting>
            );
          })}
        </Group>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Display outputs, resolution, scaling & arrangement (System → Displays)

interface DisplayMode {
  width: number;
  height: number;
  refresh_mhz: number;
}

interface DisplayOutput {
  name: string;
  description: string;
  width: number;
  height: number;
  refresh_mhz: number;
  scale: number;
  x: number;
  y: number;
  modes: DisplayMode[];
}

const SCALE_PRESETS = [1, 1.25, 1.5, 2];

export function DisplayCard() {
  const [outputs, setOutputs] = useState<DisplayOutput[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  useEffect(() => {
    let mounted = true;
    const load = () => {
      setErrorMsg('');
      echoClient
        .callMethod('evo', EVO_IFACE, 'GetOutputs', {})
        .then((res) => {
          if (!mounted) return;
          const reply = res as { outputs?: DisplayOutput[]; error?: string } | undefined;
          if (reply?.error) {
            setErrorMsg(reply.error);
            return;
          }
          if (Array.isArray(reply?.outputs)) setOutputs(reply.outputs);
          else setErrorMsg(t('Could not read displays.'));
        })
        .catch((err) => {
          if (!mounted) return;
          setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Could not load displays.'));
        })
        .finally(() => {
          if (mounted) setLoading(false);
        });
    };
    load();
    const unsub = echoClient.onSignal(EVO_IFACE, 'OutputsChanged', (data) => {
      const list = (data as { outputs?: DisplayOutput[] } | undefined)?.outputs;
      if (mounted && Array.isArray(list)) setOutputs(list);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const applyConfig = async (name: string, patch: Record<string, unknown>) => {
    setBusy(name);
    setSavedMsg('');
    setErrorMsg('');
    try {
      const res = (await echoClient.callMethod('evo', EVO_IFACE, 'SetOutputConfig', {
        name,
        ...patch,
      })) as { ok?: boolean; error?: string; outputs?: DisplayOutput[] } | undefined;
      if (res?.error || res?.ok === false) {
        setErrorMsg(res.error || t('Could not update display {name}.', { name }));
      } else if (Array.isArray(res?.outputs)) {
        setOutputs(res.outputs);
        setSavedMsg(t('Saved {name}', { name }));
      } else {
        setErrorMsg(t('Could not update display {name}.', { name }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Could not update display {name}.', { name }));
    } finally {
      setBusy((prev) => (prev === name ? null : prev));
    }
  };

  return (
    <div data-display-card="">
      <AlertBanner message={errorMsg} dataAttr="data-display-error" />
      {savedMsg && <div role="status" data-display-saved="" className="st-status">{savedMsg}</div>}
      {loading && <div className="px-pane-text">{t('Loading…')}</div>}
      {!loading && !errorMsg && outputs.length === 0 && <div className="px-pane-text">{t('No displays')}</div>}
      {outputs.map((out) => {
        const modes =
          out.modes && out.modes.length > 0
            ? out.modes
            : [{ width: out.width, height: out.height, refresh_mhz: out.refresh_mhz }];
        return (
          <Group key={out.name} title={out.description || out.name} data-display-output={out.name}>
            <div className="st-stack">
              <span className="st-field-label">{t('Resolution')}</span>
              <Dropdown
                aria-label={t('Resolution for {name}', { name: out.name })}
                data-display-resolution={out.name}
                value={`${out.width}x${out.height}`}
                disabled={busy === out.name}
                options={modes.map((m) => {
                  const hz = Math.round((m.refresh_mhz || 60000) / 1000);
                  return { value: `${m.width}x${m.height}`, label: t('{width} × {height} ({hz} Hz)', { width: m.width, height: m.height, hz }) };
                })}
                onChange={(val) => {
                  const [width, height] = String(val).split('x').map(Number);
                  if (width > 0 && height > 0) void applyConfig(out.name, { width, height });
                }}
              />
            </div>
            <div className="st-stack">
              <span className="st-field-label">{t('Scale')}</span>
              <div className="st-opts" role="radiogroup" aria-label={t('Scale for {name}', { name: out.name })}>
                {SCALE_PRESETS.map((scale) => (
                  <Radio
                    key={scale}
                    className="st-choice"
                    name={`display-scale-${out.name}`}
                    value={String(scale)}
                    checked={Math.abs(out.scale - scale) < 0.01}
                    data-display-scale={`${out.name}:${scale}`}
                    disabled={busy === out.name}
                    onChange={() => void applyConfig(out.name, { scale })}
                  >
                    {Math.round(scale * 100)}%
                  </Radio>
                ))}
              </div>
            </div>
            <div className="st-stack">
              <span className="st-field-label">{t('Position')}</span>
              <div className="st-two">
                <NumberInput
                  label="X"
                  aria-label={t('X offset for {name}', { name: out.name })}
                  data-display-x={out.name}
                  value={out.x}
                  step={10}
                  disabled={busy === out.name}
                  onChange={(x) => {
                    if (Number.isFinite(x)) void applyConfig(out.name, { x, y: out.y });
                  }}
                />
                <NumberInput
                  label="Y"
                  aria-label={t('Y offset for {name}', { name: out.name })}
                  data-display-y={out.name}
                  value={out.y}
                  step={10}
                  disabled={busy === out.name}
                  onChange={(y) => {
                    if (Number.isFinite(y)) void applyConfig(out.name, { x: out.x, y });
                  }}
                />
              </div>
            </div>
          </Group>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Power, brightness, Do Not Disturb & system reset (Settings → System)

/** `onReset` asks first; what it is given does the resetting. */
export function PowerBrightnessCard({ onReset }: { onReset: (run: () => void) => void }) {
  const percent = useSetting(SETTING_KEYS.showBatteryPercent, true, asBoolean);
  const [brightness, setBrightness] = useState<number>(80);
  const confirmedBrightnessRef = useRef<number>(80);
  const [backlightSupported, setBacklightSupported] = useState<boolean>(true);
  const [dnd, setDnd] = useState<boolean>(false);
  const [dndRevertKey, setDndRevertKey] = useState(0);
  const [battery, setBattery] = useState<BatteryStatus | null>(null);
  const [resetting, setResetting] = useState(false);
  const [resetStatus, setResetStatus] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    void Promise.allSettled([
      getSetting(SETTING_KEYS.brightness),
      getSetting(SETTING_KEYS.dnd),
      getScreenBrightness(),
      getBatteryStatus(),
    ]).then(([brightRes, dndRes, hwRes, batRes]) => {
      if (!mountedRef.current) return;
      const savedBright = brightRes.status === 'fulfilled' ? brightRes.value : null;
      const savedDnd = dndRes.status === 'fulfilled' ? dndRes.value : null;
      const hwBright = hwRes.status === 'fulfilled' ? hwRes.value : null;
      const bat = batRes.status === 'fulfilled' ? batRes.value : null;

      if (typeof hwBright?.brightness === 'number') {
        confirmedBrightnessRef.current = hwBright.brightness;
        setBrightness(hwBright.brightness);
        setBacklightSupported(hwBright.supported);
      } else {
        if (hwBright) setBacklightSupported(hwBright.supported);
        if (typeof savedBright === 'number') {
          confirmedBrightnessRef.current = savedBright;
          setBrightness(savedBright);
        }
      }
      if (typeof savedDnd === 'boolean') setDnd(savedDnd);
      if (bat) setBattery(bat);
      if (hwRes.status === 'rejected' || brightRes.status === 'rejected') {
        setErrorMsg(t('Could not load power settings.'));
      }
    });

    const offSettings = onSettingChange(({ key, value }) => {
      if (!mountedRef.current) return;
      if (key === SETTING_KEYS.brightness && typeof value === 'number') {
        confirmedBrightnessRef.current = value;
        setBrightness(value);
      }
      if (key === SETTING_KEYS.dnd && typeof value === 'boolean') setDnd(value);
    });
    const offBattery = onBatteryChanged(setBattery);
    return () => {
      mountedRef.current = false;
      offSettings();
      offBattery();
    };
  }, []);

  const handleBrightness = async (next: number) => {
    const prev = confirmedBrightnessRef.current;
    setBrightness(next);
    setErrorMsg('');
    try {
      const [, hwRes] = await Promise.all([
        setSetting(SETTING_KEYS.brightness, next),
        setScreenBrightness(next),
      ]);
      if (!mountedRef.current) return;
      if (typeof hwRes.supported === 'boolean') setBacklightSupported(hwRes.supported);
      if (!hwRes.success && hwRes.supported !== false) {
        setBrightness(prev);
        setErrorMsg(t('Could not update screen brightness.'));
        return;
      }
      const resolved = typeof hwRes.brightness === 'number' ? hwRes.brightness : next;
      confirmedBrightnessRef.current = resolved;
      setBrightness(resolved);
    } catch (err) {
      if (!mountedRef.current) return;
      setBrightness(prev);
      setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Could not update screen brightness.'));
    }
  };

  const toggleDnd = async () => {
    const prev = dnd;
    const next = !prev;
    setDnd(next);
    setErrorMsg('');
    try {
      await setSetting(SETTING_KEYS.dnd, next);
    } catch (err) {
      if (!mountedRef.current) return;
      setDnd(prev);
      setDndRevertKey((k) => k + 1);
      setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Could not update Do Not Disturb.'));
    }
  };

  const handleReset = async () => {
    if (resetting) return;
    setResetting(true);
    setResetStatus('');
    setErrorMsg('');
    try {
      const res = (await echoClient.callMethod('settings', 'org.pyxis.settings', 'reset', {})) as
        | { success?: boolean; error?: string }
        | undefined;
      if (!mountedRef.current) return;
      if (res?.error || res?.success === false) {
        setErrorMsg(res.error || t('Could not reset preferences.'));
        return;
      }
      setResetStatus(t('Settings reset.'));
      const [brightRes, dndRes] = await Promise.allSettled([
        getSetting(SETTING_KEYS.brightness),
        getSetting(SETTING_KEYS.dnd),
      ]);
      if (!mountedRef.current) return;
      const defaultBright =
        brightRes.status === 'fulfilled' && typeof brightRes.value === 'number' ? brightRes.value : 80;
      const defaultDnd = dndRes.status === 'fulfilled' && typeof dndRes.value === 'boolean' ? dndRes.value : false;
      confirmedBrightnessRef.current = defaultBright;
      setBrightness(defaultBright);
      setDnd(defaultDnd);
      setDndRevertKey((k) => k + 1);
      void setScreenBrightness(defaultBright).catch(() => {});
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Could not reset preferences.'));
    } finally {
      if (mountedRef.current) setResetting(false);
    }
  };

  const batteryText = battery
    ? battery.present && typeof battery.level === 'number'
      ? `${batterySource(battery)} · ${battery.level}%`
      : t('Plugged in')
    : t('Checking…');

  return (
    <div data-power-brightness-card="">
      <AlertBanner message={errorMsg} dataAttr="data-power-error" />
      <Group title={t('Screen')}>
        <div className="st-set st-set-slider">
          <span className="px-row-text">
            <span className="px-row-title">{t('Brightness')}</span>
            <span className="px-row-caption px-two-lines">{backlightSupported ? `${brightness}%` : t('No backlight control on this display.')}</span>
          </span>
          <div className="st-slider">
            <Slider width="100%" min={5} max={100} step={1} value={brightness} aria-label={t('Screen brightness')}
              data-system-brightness="" onChange={(next) => void handleBrightness(next)} />
          </div>
        </div>
        <Setting title={t('Do Not Disturb')} caption={t('Notifications wait quietly')}>
          <Toggle key={dndRevertKey} value={dnd} checked={dnd} onContent={t('On')} offContent={t('Off')}
            aria-label={t('Do Not Disturb')} data-system-dnd="" onChange={() => void toggleDnd()} />
        </Setting>
      </Group>
      <Group title={t('Power')}>
        <Setting data-system-battery="" title={t('Power source')}>
          <span className="px-row-state">{batteryText}</span>
        </Setting>
        <Setting title={t('Battery percentage')} caption={t('Show in the status bar')}>
          <Toggle aria-label={t('Battery percentage')} value={percent}
            onChange={({ value }) => void setSetting(SETTING_KEYS.showBatteryPercent, value).catch(() => {
              setErrorMsg(t('Could not change the battery display.'));
            })} />
        </Setting>
      </Group>
      <Group title={t('Start fresh')}>
        <Setting title={t('Reset settings')} caption={t('Your files, apps and accounts stay')}>
          <Button data-system-reset-settings="" disabled={resetting}
            onClick={() => {
              setResetStatus('');
              setErrorMsg('');
              onReset(() => void handleReset());
            }}>
            {resetting ? t('Resetting…') : t('Reset…')}
          </Button>
        </Setting>
        {resetStatus && <div role="status" data-system-reset-status="" className="st-status">{resetStatus}</div>}
      </Group>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Interactive Wi-Fi, interfaces, DNS & hostname configuration (Settings → Network)

export function NetworkConfigCard() {
  const [interfaces, setInterfaces] = useState<NetworkInterfaceInfo[]>([]);
  const [gateway, setGateway] = useState('');
  const [dnsInput, setDnsInput] = useState('');
  const [hostnameInput, setHostnameInput] = useState('');
  const [wifiList, setWifiList] = useState<WifiNetworkInfo[]>([]);
  const [wirelessAvailable, setWirelessAvailable] = useState(false);
  const [selectedSsid, setSelectedSsid] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  // The network being joined opens beneath its own row; `other` is one not in the list.
  const [other, setOther] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const joinRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [dnsInvalid, setDnsInvalid] = useState(false);
  const [hostnameInvalid, setHostnameInvalid] = useState(false);
  const mountedRef = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const [ifaces, details, scan, sysInfo] = await Promise.all([
        getNetworkInterfaces(),
        getNetworkDetails(),
        scanWifi(),
        echoClient.callMethod('system', 'org.pyxis.system', 'getInfo', {}).catch(() => null) as Promise<{
          hostname?: string;
        } | null>,
      ]);
      if (!mountedRef.current) return;
      setInterfaces(ifaces.filter((i) => i.physical !== false));
      setGateway(details.gateway);
      setDnsInput(details.dns.join(', '));
      if (sysInfo?.hostname) setHostnameInput(sysInfo.hostname);
      setWifiList(scan.networks);
      setWirelessAvailable(scan.wirelessAvailable);
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Could not load network settings.'));
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    // A network was joined or lost. Not the name servers and the hostname, which
    // may be being typed.
    const off = onNetworkChanged(() => {
      void Promise.all([getNetworkInterfaces(), getNetworkDetails(), scanWifi()]).then(([ifaces, details, scan]) => {
        if (!mountedRef.current) return;
        setInterfaces(ifaces.filter((i) => i.physical !== false));
        setGateway(details.gateway);
        setWifiList(scan.networks);
        setWirelessAvailable(scan.wirelessAvailable);
      });
    });
    return () => {
      mountedRef.current = false;
      off();
    };
  }, [refresh]);

  const openWifi = (ssid: string, isOther = false) => {
    setSelectedSsid(ssid);
    setOther(isOther);
    setWifiPassword('');
    setJoinError('');
  };

  const joinKey = other ? 'other' : `ssid ${selectedSsid}`;

  // Ready to type in, and wholly in view, wherever in the list it opened.
  useEffect(() => {
    const form = joinRef.current;
    if (!form) return;
    form.querySelector('input')?.focus({ preventScroll: true });
    form.scrollIntoView?.({ block: 'nearest' });
  }, [joinKey]);

  const handleScan = async () => {
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const scan = await scanWifi();
      if (!mountedRef.current) return;
      setWifiList(scan.networks);
      setWirelessAvailable(scan.wirelessAvailable);
      setStatusMsg(scan.wirelessAvailable ? tn(scan.networks.length, { one: '{count} network found', other: '{count} networks found' }) : t('No Wi-Fi adapter'));
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Could not scan Wi-Fi networks.'));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleConnect = async () => {
    const ssid = selectedSsid.trim();
    if (!ssid || busy) return;
    setBusy(true);
    setJoining(true);
    setStatusMsg('');
    setErrorMsg('');
    setJoinError('');
    try {
      const res = await connectWifi(ssid, wifiPassword, undefined, other);
      if (!mountedRef.current) return;
      if (res.success) {
        setStatusMsg(res.message || t('Saved {name}', { name: ssid }));
        openWifi('');
        await refresh();
      } else {
        setJoinError(res.message || t('Could not join Wi-Fi.'));
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setJoinError(err instanceof Error ? installErrorText(err.message) : t('Could not join Wi-Fi.'));
    } finally {
      if (mountedRef.current) {
        setBusy(false);
        setJoining(false);
      }
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await disconnectWifi();
      if (!mountedRef.current) return;
      if (res.success) {
        setStatusMsg(t('Disconnected'));
        await refresh();
      } else {
        setErrorMsg(t('Could not disconnect.'));
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Could not disconnect.'));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleToggleIface = async (iface: NetworkInterfaceInfo) => {
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await setInterfaceEnabled(iface.name, !iface.isUp);
      if (!mountedRef.current) return;
      if (!res.success) {
        setErrorMsg(t(iface.isUp ? 'Could not turn {name} off.' : 'Could not turn {name} on.', { name: iface.name }));
        return;
      }
      setStatusMsg(t(iface.isUp ? '{name} is off.' : '{name} is on.', { name: iface.name }));
      await refresh();
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Could not change {name}.', { name: iface.name }));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleSaveDns = async () => {
    if (busy) return;
    const { servers, error } = validateDnsInput(dnsInput);
    if (error) {
      setDnsInvalid(true);
      setStatusMsg('');
      setErrorMsg(error);
      return;
    }
    setDnsInvalid(false);
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await setNetworkDns(servers);
      if (!mountedRef.current) return;
      if (res.success) {
        setStatusMsg(t('DNS updated ({servers})', { servers: servers.join(', ') }));
      } else {
        setErrorMsg(t('Could not update DNS nameservers.'));
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Invalid DNS address.'));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleSaveHostname = async () => {
    if (busy) return;
    const { hostname, error } = validateHostname(hostnameInput);
    if (error) {
      setHostnameInvalid(true);
      setStatusMsg('');
      setErrorMsg(error);
      return;
    }
    setHostnameInvalid(false);
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await setSystemHostname(hostname);
      if (!mountedRef.current) return;
      if (res.success) {
        setHostnameInput(res.hostname || hostname);
        setStatusMsg(t('Hostname set to {name}', { name: res.hostname || hostname }));
      } else {
        setErrorMsg(t('Could not update hostname.'));
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(err instanceof Error ? installErrorText(err.message) : t('Invalid hostname.'));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const onEnter = (act: () => Promise<void>) => (e: ReactKeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    void act();
  };

  const joinForm = (secured: boolean) => (
    <div className="st-join" data-wifi-join="" ref={joinRef}>
      {other && (
        <label className="st-stack">
          <span className="st-field-label">{t('Network name')}</span>
          <Input type="text" aria-label={t('Wi-Fi network name')} data-wifi-ssid-input="" value={selectedSsid}
            onChange={(e) => setSelectedSsid(e.target.value)} onKeyDown={onEnter(handleConnect)} />
        </label>
      )}
      <div className="st-save-field">
        {secured ? (
          <label className="st-stack">
            <span className="st-field-label">{t('Password')}</span>
            <Input type="password" aria-label={t('Wi-Fi password')} data-wifi-password="" value={wifiPassword}
              onChange={(e) => setWifiPassword(e.target.value)} onKeyDown={onEnter(handleConnect)} />
          </label>
        ) : (
          <span className="st-note st-join-open">{t('No password needed')}</span>
        )}
        <Button data-wifi-connect="" disabled={busy || !selectedSsid.trim()} onClick={() => void handleConnect()}>
          {joining ? t('Joining…') : t('Join')}
        </Button>
      </div>
      {joinError && <div role="alert" data-wifi-join-error="" className="st-error">{joinError}</div>}
    </div>
  );

  // The section's body and foot: the actions here work on what the island holds.
  return (
    <div data-network-config="" className="px-pane">
      <div className="px-pane-body">
        <AlertBanner message={errorMsg} dataAttr="data-net-config-error" />
        <div className="st-cols">
          <div className="st-col">
            <Group title={t('Wi-Fi networks')} data-network-wifi="">
              {!wirelessAvailable && wifiList.length === 0 ? (
                <div className="st-note">{t('No Wi-Fi adapter')}</div>
              ) : (
                <>
                  {wifiList.map((net) => {
                    const open = !other && selectedSsid === net.ssid;
                    return (
                      <Fragment key={net.ssid}>
                        <Item
                          variant="plain"
                          hoverable
                          className={`px-row${open ? ' on' : ''}`}
                          data-wifi-network={net.ssid}
                          onClick={() => !open && openWifi(net.ssid)}
                        >
                          <span className="px-row-text">
                            <span className="px-row-title">{net.ssid}</span>
                            <span className="px-row-caption">{[net.security, `${net.signal}%`].filter(Boolean).join(' · ')}</span>
                          </span>
                          {net.connected && <span className="px-row-state">{t('Connected')}</span>}
                        </Item>
                        {open && !net.connected && joinForm(net.security !== 'Open')}
                      </Fragment>
                    );
                  })}
                  <Item
                    variant="plain"
                    hoverable
                    className={`px-row${other ? ' on' : ''}`}
                    data-wifi-other=""
                    onClick={() => !other && openWifi('', true)}
                  >
                    <span className="px-row-text">
                      <span className="px-row-title">{t('Another network')}</span>
                      <span className="px-row-caption">{t('One that hides its name')}</span>
                    </span>
                  </Item>
                  {other && joinForm(true)}
                </>
              )}
            </Group>
          </div>
          <div className="st-col">
            <Group title={t('Connections')} data-network-interfaces="">
              {interfaces.length === 0 && <div className="st-note">{t('No interfaces')}</div>}
              {interfaces.map((iface) => (
                <Setting
                  key={iface.name}
                  data-net-iface={iface.name}
                  title={`${iface.name} (${iface.type})`}
                  caption={[iface.isUp ? t('Up') : t('Down'), iface.ipv4 || t('No IPv4'), iface.macAddress].filter(Boolean).join(' · ')}
                >
                  {iface.name !== 'lo' && (
                    <Button
                      data-net-iface-toggle={iface.name}
                      aria-label={iface.isUp ? t('Disable {name}', { name: iface.name }) : t('Enable {name}', { name: iface.name })}
                      disabled={busy}
                      onClick={() => void handleToggleIface(iface)}
                    >
                      {iface.isUp ? t('Disable') : t('Enable')}
                    </Button>
                  )}
                </Setting>
              ))}
              {gateway && (
                <Setting title={t('Gateway')}>
                  <span className="px-row-state">{gateway}</span>
                </Setting>
              )}
            </Group>
            <Group title={t('Names')} data-network-dns-hostname="">
          <div className="st-save-field">
            <label className="st-stack">
              <span className="st-field-label">{t('DNS servers')}</span>
              <Input
                type="text"
                aria-label={t('DNS servers')}
                aria-invalid={dnsInvalid || undefined}
                className={dnsInvalid ? 'invalid' : undefined}
                data-net-dns-input=""
                value={dnsInput}
                placeholder="1.1.1.1, 8.8.8.8"
                onChange={(e) => {
                  setDnsInput(e.target.value);
                  if (dnsInvalid) setDnsInvalid(false);
                }}
                onKeyDown={onEnter(handleSaveDns)}
              />
            </label>
            <Button data-net-dns-save="" disabled={busy} onClick={() => void handleSaveDns()}>
              {t('Save')}
            </Button>
          </div>
          <div className="st-save-field">
            <label className="st-stack">
              <span className="st-field-label">{t('Hostname')}</span>
              <Input
                type="text"
                aria-label={t('Hostname')}
                aria-invalid={hostnameInvalid || undefined}
                className={hostnameInvalid ? 'invalid' : undefined}
                data-net-hostname-input=""
                value={hostnameInput}
                placeholder={t('pyxis')}
                onChange={(e) => {
                  setHostnameInput(e.target.value);
                  if (hostnameInvalid) setHostnameInvalid(false);
                }}
                onKeyDown={onEnter(handleSaveHostname)}
              />
            </label>
            <Button data-net-hostname-save="" disabled={busy} onClick={() => void handleSaveHostname()}>
              {t('Save')}
            </Button>
          </div>
            </Group>
          </div>
        </div>
      </div>
      <div className="px-pane-foot px-behind">
        <div className="px-pane-acts">
          <Button data-wifi-scan="" disabled={busy} onClick={() => void handleScan()}>
            {t('Scan')}
          </Button>
          <Button data-wifi-disconnect="" disabled={busy} onClick={() => void handleDisconnect()}>
            {t('Disconnect')}
          </Button>
          {statusMsg && <span role="status" data-net-config-status="" className="px-foot-note">{statusMsg}</span>}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The disks (About) and what Pyxis is running (About → Services)

/** Reads when it opens and again each time `revision` moves; what it last read stays meanwhile. */
function useReading<T>(read: () => Promise<T[]>, failed: string, revision: number) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    void read()
      .then((list) => {
        if (!live) return;
        setItems(list);
        setError('');
      })
      .catch((err) => {
        if (live) setError(err instanceof Error ? installErrorText(err.message) : failed);
      });
    return () => {
      live = false;
    };
  }, [read, failed, revision]);
  return { items, error };
}

export function StorageCard({ revision }: { revision: number }) {
  const { items, error } = useReading<StoragePartition>(getStorageInfo, t('Could not read the disks.'), revision);
  return (
    <div data-storage-card="">
      <AlertBanner message={error} dataAttr="data-diagnostics-error" />
      {!items && !error && <div className="st-note">{t('Loading…')}</div>}
      {items?.length === 0 && <div className="st-note">{t('No disks reported')}</div>}
      {items?.map((part) => (
        <div key={part.mountPoint} data-storage-mount={part.mountPoint} className="st-set st-disk">
          <span className="px-row-text">
            <span className="px-row-title">{part.mountPoint === '/' ? t('This device') : part.mountPoint}</span>
            <span className="px-row-caption px-two-lines">
              {t('{used} of {total} used · {available} free', { used: formatBytes(part.used), total: formatBytes(part.total), available: formatBytes(part.available) })}
            </span>
          </span>
          <ProgressBar value={part.total > 0 ? Math.min(100, Math.round((part.used / part.total) * 100)) : 0} width="100%" height="6px" />
        </div>
      ))}
    </div>
  );
}

export function ServicesCard() {
  const [revision, setRevision] = useState(0);
  const { items, error } = useReading<SystemServiceStatus>(listSystemServices, t('Could not list the services.'), revision);
  const down = items?.filter((s) => !s.reachable).length ?? 0;
  return (
    <div data-diagnostics-card="" className="px-pane">
      <div className="px-pane-body">
        <AlertBanner message={error} dataAttr="data-services-error" />
        {!items && !error && <div className="px-pane-text">{t('Loading…')}</div>}
        {items?.length === 0 && <div className="px-pane-text">{t('No services reported')}</div>}
        <Group>
          {items?.map((svc) => (
            <Setting key={svc.destination || svc.name} data-service-status={svc.name} title={svc.name} caption={svc.kind}>
              <span className={`px-row-state${svc.reachable ? '' : ' st-down'}`}>{svc.reachable ? t('Online') : t('Offline')}</span>
            </Setting>
          ))}
        </Group>
      </div>
      <div className="px-pane-foot px-behind">
        <div className="px-pane-acts">
          <Button data-services-refresh="" onClick={() => setRevision((n) => n + 1)}>
            {t('Refresh')}
          </Button>
          {!!items?.length && (
            <span role="status" className="px-foot-note">
              {down === 0 ? t('All {count} answer', { count: items.length }) : t('{down} of {count} don’t answer', { down, count: items.length })}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
