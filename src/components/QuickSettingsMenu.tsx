import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Avatar, FilterButton, ToolButton, Slider, Toggle } from 'remochi';
import {
  Battery,
  BatteryCharging,
  BatteryLow,
  BellOff,
  Moon,
  Settings,
  SunMedium,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  EthernetPort,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  batterySource,
  useBatteryStatus,
  useNetworkStatus,
  useSetting,
  asBoolean,
  asNumber,
  setSetting,
  setScreenBrightness,
  SETTING_KEYS,
  usePyxisTheme,
  useEcho,
  echoClient,
  useNowPlaying,
  useOutputVolume,
  useClock,
  waterdrop,
  lock as lockSession,
  logout as logoutSession,
  listAccounts,
  getSessionState,
  switchUser,
  type Account,
  t,
} from '@pyxis/app-sdk';
import { useMotion } from '../useMotion';
import { PANEL_ENTER, PANEL_REST, SCRIM_IN, SCRIM_OUT, TRANSITION } from '../motion';
import { STATUS_STRIP_HEIGHT } from './TopSystemBar';
import { NowPlayingCard } from './NowPlayingCard';
import { ShellDialog, ShellPill } from './ShellDialog';
import './QuickSettingsMenu.css';

/** Shared track colour for sliders and switches. */
const ACCENT = 'var(--color-primary, #21808d)';

/**
 * The panel hangs this far below the status strip, 14 px from the screen's
 * right edge. `alpha5-bridge-deny` places its clicks from those two anchors.
 */
const PANEL_GAP = 8;
const PANEL_RIGHT = 14;

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [role="switch"]:not([aria-disabled="true"]), [role="slider"]:not([aria-disabled="true"]), [tabindex]:not([tabindex="-1"])';

function QuickSwitch({ label, value, icon, onChange }: {
  label: string;
  value: boolean;
  icon: React.ReactNode;
  onChange: () => void;
}) {
  return (
    <div className="px-qs-switch" data-on={value}>
      {icon}
      <span>{label}</span>
      <Toggle aria-label={label} value={value} onChange={onChange} colorActive="var(--qs-switch-on)" />
    </div>
  );
}

interface QuickSettingsMenuProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  /** Open with the power options out: the power button was held. */
  showPower?: boolean;
  contentRef?: React.Ref<HTMLDivElement>;
  onLaunchApp?: (appId: string) => void;
  /** Told whenever the Restart/Shut Down confirmation dialog opens or closes. */
  onConfirmOpenChange?: (open: boolean) => void;
}

export const QuickSettingsMenu: React.FC<QuickSettingsMenuProps> = ({
  isOpen,
  onOpenChange,
  showPower = false,
  contentRef,
  onLaunchApp,
  onConfirmOpenChange,
}) => {
  const { tr, to } = useMotion();
  const echo = useEcho();
  const theme = usePyxisTheme('light');
  const darkMode = theme === 'dark';
  const battery = useBatteryStatus();
  const network = useNetworkStatus();
  const wired = !!network?.connected && network.type === 'ethernet';
  const clock = useClock();
  const headingId = useId();
  const powerId = useId();
  const powerButton = useRef<HTMLButtonElement>(null);
  const [powerOpen, setPowerOpen] = useState(false);

  const localPanelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const setPanelRef = useCallback(
    (node: HTMLDivElement | null) => {
      localPanelRef.current = node;
      if (typeof contentRef === 'function') {
        contentRef(node);
      } else if (contentRef && typeof contentRef === 'object') {
        (contentRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
      }
    },
    [contentRef]
  );

  // Output volume from PipeWire via Echo IPC
  const { volume, muted, changeVolume, toggleMute } = useOutputVolume(isOpen);
  const nowPlaying = useNowPlaying(isOpen);
  // Live from the settings bus. The panel's contents mount when it opens, and
  // remochi's controlled Slider follows external value changes in place.
  const brightness = useSetting(SETTING_KEYS.brightness, 80, asNumber);
  const dnd = useSetting(SETTING_KEYS.dnd, false, asBoolean);
  const [confirmAction, setConfirmActionState] = useState<'shutdown' | 'reboot' | null>(null);
  // The action the dialog last asked about, so its text doesn't change while
  // it fades out after a cancel.
  const [shownAction, setShownAction] = useState<'shutdown' | 'reboot'>('reboot');
  const setConfirmAction = (action: 'shutdown' | 'reboot' | null) => {
    setConfirmActionState(action);
    if (action) setShownAction(action);
  };
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [activeUser, setActiveUser] = useState<string>('geckouser');

  // If Quick Settings is closed externally, clear any pending confirm state.
  const [powerShown, setPowerShown] = useState(false);
  if (powerShown !== (isOpen && showPower)) {
    setPowerShown(isOpen && showPower);
    if (isOpen && showPower) setPowerOpen(true);
  }
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (!isOpen) setPowerOpen(false);
    if (!isOpen && confirmAction !== null) {
      setConfirmActionState(null);
    }
  }

  const confirmOpen = confirmAction !== null;
  useEffect(() => {
    onConfirmOpenChange?.(confirmOpen);
  }, [confirmOpen, onConfirmOpenChange]);
  useEffect(() => {
    return () => {
      onConfirmOpenChange?.(false);
    };
  }, [onConfirmOpenChange]);

  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    void Promise.all([listAccounts(), getSessionState()])
      .then(([users, state]) => {
        if (!mounted) return;
        setAccounts(users);
        if (state?.user) setActiveUser(state.user);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isOpen]);

  // Initial focus + focus restore on close/unmount.
  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTimer = window.setTimeout(() => {
      const panel = localPanelRef.current;
      if (!panel) return;
      const first = panel.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (first ?? panel).focus();
    }, 0);
    return () => {
      window.clearTimeout(focusTimer);
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected) {
        prev.focus();
      }
    };
  }, [isOpen]);

  const handleSwitchUser = async (user: string) => {
    onOpenChange(false);
    try {
      await switchUser(user);
    } catch {
      /* non-fatal: session switch failed or unavailable */
    }
  };

  useEffect(() => {
    if (powerOpen) document.getElementById(powerId)?.scrollIntoView?.({ block: 'nearest' });
  }, [powerOpen, powerId]);

  // Close on Escape key & trap Tab focus inside the panel (while confirm dialog is not active).
  useEffect(() => {
    if (!isOpen || confirmOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (powerOpen) {
          setPowerOpen(false);
          powerButton.current?.focus();
        } else {
          onOpenChange(false);
        }
        return;
      }
      if (e.key === 'Tab') {
        const panel = localPanelRef.current;
        if (!panel) return;
        const focusables = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(
          (el) => !el.closest('[inert], [hidden]') && (el.offsetParent !== null || el === document.activeElement)
        );
        if (focusables.length === 0) {
          e.preventDefault();
          e.stopPropagation();
          panel.focus();
          return;
        }
        const at = focusables.indexOf(document.activeElement as HTMLElement);
        const next = e.shiftKey
          ? at <= 0
            ? focusables.length - 1
            : at - 1
          : at === focusables.length - 1
            ? 0
            : at + 1;
        e.preventDefault();
        e.stopPropagation();
        focusables[next]?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, confirmOpen, powerOpen, onOpenChange]);

  const handleBrightnessChange = (b: number) => {
    void setSetting(SETTING_KEYS.brightness, b).catch(() => {});
    const applyBrightness =
      (echo as { setScreenBrightness?: (level: number) => Promise<unknown> }).setScreenBrightness ??
      setScreenBrightness;
    void applyBrightness(b).catch(() => {});
  };

  const handleDndToggle = () => {
    void setSetting(SETTING_KEYS.dnd, !dnd).catch(() => {});
  };

  const handleConfirmPower = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    onOpenChange(false);
    if (action !== 'shutdown' && action !== 'reboot') return;
    // Best-effort close running non-shell app sessions so open apps can flush
    // state before the kernel halts (echo's PowerService also drains them).
    try {
      const drain = (async () => {
        const res = (await echoClient.callMethod('appHost', 'org.pyxis.appHost', 'ListRunningApps', {})) as
          | { sessions?: Array<{ sessionId: string; appId: string; state?: string }> }
          | undefined;
        const targets = (res?.sessions ?? []).filter(
          (s) =>
            s.appId !== 'org.pyxis.bloom' &&
            s.appId !== 'org.pyxis.bloom-overlay' &&
            s.appId !== 'bloom' &&
            s.appId !== 'lock' &&
            (s.state === 'running' || s.state === 'suspended')
        );
        await Promise.allSettled(
          targets.map((s) =>
            echoClient.callMethod('appHost', 'org.pyxis.appHost', 'CloseApp', { sessionId: s.sessionId })
          )
        );
      })();
      await Promise.race([drain, new Promise<void>((r) => setTimeout(r, 150))]);
    } catch {
      /* non-fatal; kernel poweroff still proceeds */
    }
    try {
      if (action === 'shutdown') {
        await echo.shutdown();
      } else {
        await echo.reboot();
      }
    } catch {
      /* non-fatal: power action failed or refused */
    }
  };

  // Lock now: the session service locks and Evo covers the screen; the lock
  // screen arrives by LockChanged, and closes this panel with the rest.
  const handleLock = async () => {
    onOpenChange(false);
    try {
      await lockSession();
    } catch {
      /* non-fatal */
    }
  };

  const handleSleep = async () => {
    onOpenChange(false);
    try {
      await echo.sleep();
    } catch {
      /* non-fatal */
    }
  };

  const handleLogout = async () => {
    onOpenChange(false);
    try {
      await logoutSession();
    } catch {
      /* non-fatal */
    }
  };

  const hasBattery = battery?.present === true && battery.level !== null;
  const isPlugged = !!battery && (battery.charging || battery.plugged === true);
  const BatteryGlyph = isPlugged
    ? BatteryCharging
    : hasBattery && battery.level! <= 20
    ? BatteryLow
    : Battery;

  const formattedDate = new Date(Date.UTC(clock.year, clock.month - 1, clock.day)).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

  return (
    <>
      {/* Click-outside backdrop */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            data-qs-scrim=""
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: tr(SCRIM_IN) }}
            exit={{ opacity: 0, transition: tr(SCRIM_OUT) }}
            onClick={isOpen ? () => onOpenChange(false) : undefined}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1299,
              background: 'rgba(8, 10, 24, 0.22)',
              pointerEvents: isOpen ? 'auto' : 'none',
            }}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            ref={setPanelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={headingId}
            tabIndex={-1}
            data-quick-settings
            className="px-ui px-quick-panel"
            initial={to({ ...PANEL_ENTER, y: -8 })}
            animate={{ ...to(PANEL_REST), transition: tr(TRANSITION.open) }}
            exit={{ ...to({ ...PANEL_ENTER, y: -8 }), transition: tr(TRANSITION.close) }}
            style={{
              position: 'fixed',
              top: STATUS_STRIP_HEIGHT + PANEL_GAP,
              right: PANEL_RIGHT,
              width: 360,
              maxWidth: `calc(100vw - ${2 * PANEL_RIGHT}px)`,
              maxHeight: `calc(100vh - ${STATUS_STRIP_HEIGHT + PANEL_GAP + 72}px)`,
              overflow: 'hidden',
              zIndex: 1300,
              pointerEvents: isOpen ? 'auto' : 'none',
              transformOrigin: 'top right',
              borderRadius: 'var(--px-corner)',
              background: 'var(--px-material-strong)',
              color: 'var(--px-material-ink)',
              boxShadow:
                '0 20px 50px rgba(0, 0, 0, 0.3), inset 0 0 0 1px color-mix(in srgb, var(--px-material-ink) 10%, transparent)',
              padding: '18px 20px 0',
              display: 'flex',
              flexDirection: 'column',
              gap: 'clamp(8px, 10vh - 58px, 16px)',
            }}
          >
            <header className="px-qs-header">
              <div>
                <h2 id={headingId} data-qs-heading className="px-display">{t('Quick settings')}</h2>
                <div data-qs-date="">{formattedDate}</div>
              </div>
              <span className="px-qs-battery" title={battery && isPlugged ? batterySource(battery) : undefined}>
                <BatteryGlyph size={18} />
                {hasBattery ? `${battery!.level}%` : t('AC')}
              </span>
              {onLaunchApp && (
                <ToolButton size={36} className="px-qs-icon" title={t('Open System Settings')} aria-label={t('Open System Settings')}
                  onClick={() => {
                    onOpenChange(false);
                    onLaunchApp('org.pyxis.settings');
                  }}>
                  <Settings size={18} />
                </ToolButton>
              )}
            </header>

            <div className="px-qs-body">
              {nowPlaying && nowPlaying.status !== 'stopped' && (
                <NowPlayingCard now={nowPlaying} onOpen={onLaunchApp && (() => {
                  onOpenChange(false);
                  onLaunchApp(nowPlaying.appId);
                })} />
              )}
              <div className="px-qs-network" data-connected={network?.connected}>
                {!network?.connected ? <WifiOff size={19} /> : wired ? <EthernetPort size={19} /> : <Wifi size={19} />}
                <span>{wired ? t('Wired') : t('Wi-Fi')}</span>
                <strong>{!network?.connected ? t('Offline') : wired ? t('Connected') : network.ssid || t('Connected')}</strong>
              </div>

              <div className="px-qs-sliders">
                <div className="px-qs-level">
                  <ToolButton size={32} className="px-qs-mute" data-muted={muted} onClick={toggleMute}
                    disabled={volume === null}
                    title={volume === null ? t('No audio output') : muted ? t('Unmute') : t('Mute')}
                    aria-label={volume === null ? t('No audio output') : muted ? t('Unmute') : t('Mute')}>
                    {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
                  </ToolButton>
                  <span>{t('Volume')}</span>
                  <span className="px-qs-value">{volume === null ? t('Unavailable') : muted ? t('Muted') : `${volume}%`}</span>
                  <div data-qs-slider="volume" inert={volume === null} style={{ opacity: volume === null ? 0.4 : 1 }}>
                    <Slider compact aria-label={t('Volume')} value={volume ?? 0} min={0} max={100} width="100%"
                      color={ACCENT} onChange={changeVolume} />
                  </div>
                </div>
                <div className="px-qs-level">
                  <SunMedium size={18} />
                  <span>{t('Brightness')}</span>
                  <span className="px-qs-value">{brightness}%</span>
                  <div data-qs-slider="brightness">
                    <Slider compact aria-label={t('Brightness')} value={brightness} min={10} max={100} width="100%"
                      color={ACCENT} onChange={handleBrightnessChange} />
                  </div>
                </div>
              </div>

              <div className="px-qs-switches">
                <QuickSwitch label={t('Do Not Disturb')} icon={<BellOff size={17} />} value={dnd} onChange={handleDndToggle} />
                <QuickSwitch label={t('Dark Theme')} icon={<Moon size={17} />} value={darkMode}
                  onChange={() => void setSetting(SETTING_KEYS.theme, darkMode ? 'light' : 'dark').catch(() => {})} />
              </div>

              <div className="px-qs-session">
                <ShellPill data-qs-action="lock" onClick={handleLock}>{t('Lock')}</ShellPill>
                <ShellPill ref={powerButton} data-qs-action="power" aria-expanded={powerOpen}
                  aria-controls={powerId} onClick={() => setPowerOpen(!powerOpen)}>{t('Power')}</ShellPill>
                <div className="px-qs-options" id={powerId} role="group" aria-label={t('Power options')} hidden={!powerOpen}>
                  <ShellPill onClick={handleSleep}>{t('Sleep')}</ShellPill>
                  <ShellPill data-qs-action="logout" onClick={handleLogout}>{t('Log Out')}</ShellPill>
                  <ShellPill onClick={() => setConfirmAction('reboot')}>{t('Restart')}</ShellPill>
                  <ShellPill kind="destructive" onClick={() => setConfirmAction('shutdown')}>{t('Shut Down')}</ShellPill>
                </div>
              </div>

              {accounts.length > 1 && (
                <div
                  data-qs-users=""
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    paddingTop: 8,
                    borderTop: '1px solid color-mix(in srgb, var(--px-material-ink) 10%, transparent)',
                  }}
                >
                  <span style={{ fontSize: 12, color: 'var(--px-material-ink-quiet)', flexShrink: 0 }}>
                    {t('Switch user')}
                  </span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', minWidth: 0 }}>
                    {accounts.map((acct) => {
                      const isCurrent = acct.user === activeUser;
                      const label = acct.display_name || acct.user;
                      const initial = [...label][0]?.toUpperCase() ?? '';
                      return (
                        <FilterButton active={isCurrent}
                          key={acct.user}
                          data-qs-user={acct.user}
                          data-active={isCurrent ? 'true' : 'false'}
                          disabled={isCurrent}
                          title={label}
                          onClick={() => void handleSwitchUser(acct.user)}
                          style={{
                            height: 28,
                            maxWidth: 150,
                            minWidth: 0,
                            padding: '0 10px 0 4px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            borderRadius: waterdrop(28),
                            opacity: 1,
                            color: 'var(--px-material-ink)',
                            fontFamily: 'var(--px-font-ui)',
                            fontSize: 12,
                            cursor: isCurrent ? 'default' : 'pointer',
                          }}
                        >
                          <Avatar size={20} initials={initial}
                            style={{ background: acct.accent || '#7c6cf0', color: '#fff', fontSize: 11 }} />
                          <span
                            style={{
                              minWidth: 0,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {label}
                          </span>
                        </FilterButton>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <ShellDialog
        open={confirmAction !== null}
        id={shownAction === 'shutdown' ? 'shutdown' : 'restart'}
        title={shownAction === 'shutdown' ? t('Shut down Pyxis?') : t('Restart Pyxis?')}
        confirmLabel={shownAction === 'shutdown' ? t('Shut down') : 'Restart'}
        confirmKind="destructive"
        cancelLabel="Cancel"
        onConfirm={handleConfirmPower}
        onCancel={() => setConfirmAction(null)}
      >
        {t('Open apps will close.')}
      </ShellDialog>
    </>
  );
};

export default QuickSettingsMenu;
