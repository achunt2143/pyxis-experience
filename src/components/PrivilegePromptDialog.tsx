import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { ArrowBigUpDash } from 'lucide-react';
import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import {
  authenticatePrivilege,
  dismissPrivilegePrompt,
  type PrivilegePromptRequest,
  t,
  tn,
  tx,
} from '@pyxis/app-sdk';
import { appById } from '../apps/registry';
import { useApps } from '../hooks/useApps';
import { getActiveLockPhase, subscribeActiveLockPhase } from '../lock/lockUi';
import { useMotion } from '../useMotion';
import { PANEL_ENTER, PANEL_REST, SCRIM_IN, SCRIM_OUT, TRANSITION } from '../motion';
import { DialogSurface, Input } from 'remochi';
import { AppDropIcon } from './AppDropIcon';
import {
  ShellPill,
  getFocusableElements,
  isTopModalLayer,
  registerModalLayer,
  unregisterModalLayer,
} from './ShellDialog';

export const PRIVILEGE_DIALOG_Z_INDEX = 1450;

const MotionSurface = motion.create(DialogSurface);

const SHELL_REQUESTERS = new Set([
  'org.pyxis.bloom',
  'org.pyxis.bloom-overlay',
  'bloom',
  'bloom-overlay',
]);

// eslint-disable-next-line react-refresh/only-export-components
export const PrivilegeLockContext = createContext(false);

export interface PrivilegePromptDialogProps {
  request: PrivilegePromptRequest | null;
  onDismiss?: () => void;
  onAuthenticated?: () => void;
  suppressed?: boolean;
}

function formatDurationPhrase(durationSecs?: number): string {
  const secs = durationSecs && durationSecs > 0 ? durationSecs : 300;
  const mins = Math.max(1, Math.round(secs / 60));
  return tn(mins, { one: '{count} minute', other: '{count} minutes' });
}

function formatWaitCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

interface ActionCopy {
  title: string;
  sentence: React.ReactNode;
}

/**
 * Title and sentence for a request. Filled only from Echo's `details` and the
 * app's trusted name (Nova's), never from `reason` or anything else the app
 * wrote. No action, or `filesystem.system-write`, keeps the original wording.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function describeAction(
  request: Pick<PrivilegePromptRequest, 'action' | 'details'>,
  appName: string,
  durationPhrase: string
): ActionCopy {
  const d = request.details ?? {};
  const strong = (text: string) => <strong>{text}</strong>;
  const app = strong(appName);
  switch (request.action) {
    case undefined:
    case '':
    case 'filesystem.system-write':
      return {
        title: t('System files'),
        sentence: tx('{app} wants to change system files for {time}.', { app: appName, time: durationPhrase }),
      };
    case 'package.install': {
      const name = d.title || d.package;
      if (!name) return { title: t('Install software'), sentence: tx('{app} wants to install software.', { app }) };
      return {
        title: t('Install software'),
        sentence: d.version
          ? tx('{app} wants to install {name} {version}.', { app, name: strong(name), version: d.version })
          : tx('{app} wants to install {name}.', { app, name: strong(name) }),
      };
    }
    case 'package.remove':
      return {
        title: t('Remove software'),
        sentence: d.package
          ? tx('{app} wants to remove {name}.', { app, name: strong(d.package) })
          : tx('{app} wants to remove software.', { app }),
      };
    case 'network.manage':
      return {
        title: t('Change network settings'),
        sentence: d.ssid
          ? tx('{app} wants to join the Wi-Fi network {name}.', { app, name: strong(d.ssid) })
          : d.dns
            ? tx('{app} wants to change the DNS servers to {servers}.', { app, servers: strong(d.dns) })
            : d.hostname
              ? tx('{app} wants to change the hostname to {name}.', { app, name: strong(d.hostname) })
              : d.interface
                ? tx('{app} wants to change the network interface {name}.', { app, name: strong(d.interface) })
                : tx('{app} wants to change network settings.', { app }),
      };
    case 'system.update':
      if (d.operation === 'setChannel') {
        return {
          title: t('Change update channel'),
          sentence: d.channel
            ? tx('{app} wants to change the Pyxis update channel to {channel}.', { app, channel: strong(d.channel) })
            : tx('{app} wants to change the Pyxis update channel.', { app }),
        };
      }
      if (d.operation === 'download') {
        return {
          title: t('Download Pyxis update'),
          sentence: tx('{app} wants to download and prepare a Pyxis update. It takes effect on restart.', { app }),
        };
      }
      return { title: t('Pyxis updates'), sentence: tx('{app} wants to manage Pyxis updates.', { app }) };
    case 'accounts.manage':
      return {
        title: t('Manage users'),
        sentence: d.username
          ? tx('{app} wants to create or remove the user {name}.', { app, name: strong(d.username) })
          : tx('{app} wants to create or remove a user account.', { app }),
      };
    default:
      return { title: t('System settings'), sentence: tx('{app} wants to change system settings.', { app }) };
  }
}

interface PrivilegePromptScrimProps {
  request: PrivilegePromptRequest;
  formRef: React.RefObject<HTMLFormElement | null>;
  inputRef: React.RefObject<HTMLInputElement | null>;
  titleId: string;
  bodyId: string;
  appName: string;
  durationPhrase: string;
  password: string;
  submitting: boolean;
  waiting: boolean;
  capsLock: boolean;
  displayedError: string | null;
  attemptsLeft: number | null;
  onPasswordChange: (value: string) => void;
  onSyncCaps: (e: React.KeyboardEvent) => void;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}

function PrivilegePromptScrim({
  request,
  formRef,
  inputRef,
  titleId,
  bodyId,
  appName,
  durationPhrase,
  password,
  submitting,
  waiting,
  capsLock,
  displayedError,
  attemptsLeft,
  onPasswordChange,
  onSyncCaps,
  onSubmit,
  onCancel,
}: PrivilegePromptScrimProps) {
  const { tr, to } = useMotion();
  const isPresent = useIsPresent();
  const copy = describeAction(request, appName, durationPhrase);

  return (
    <motion.div
      key="privilege-scrim"
      data-shell-region={isPresent ? '' : undefined}
      data-privilege-scrim=""
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: tr(SCRIM_IN) }}
      exit={{ opacity: 0, transition: tr(SCRIM_OUT) }}
      onClick={(e) => {
        if (isPresent && e.target === e.currentTarget) onCancel();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: PRIVILEGE_DIALOG_Z_INDEX,
        background: 'rgba(8, 10, 24, 0.36)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        pointerEvents: isPresent ? 'auto' : 'none',
      }}
    >
      <MotionSurface
        as="form"
        ref={formRef}
        onSubmit={onSubmit}
        aria-describedby={bodyId}
        data-privilege-dialog=""
        data-privilege-request-action={request.action}
        title={copy.title}
        titleProps={{ id: titleId }}
        icon={<AppDropIcon appId={request.appId} size={32} />}
        contentProps={{ style: { display: 'flex', flexDirection: 'column', gap: 12 } }}
        initial={to(PANEL_ENTER)}
        animate={{ ...to(PANEL_REST), transition: tr(TRANSITION.open) }}
        exit={{ ...to(PANEL_ENTER), transition: tr(TRANSITION.close) }}
        style={{ width: 420 }}
        actions={<>
          <ShellPill
            kind="secondary"
            data-privilege-action="cancel"
            disabled={submitting}
            onClick={onCancel}
          >
            {t('Cancel')}
          </ShellPill>
          <ShellPill
            kind="primary"
            type="submit"
            data-privilege-action="unlock"
            disabled={submitting || waiting}
          >
            {submitting ? t('Unlocking…') : t('Unlock')}
          </ShellPill>
        </>}
      >
        <div
          id={bodyId}
          style={{ display: 'flex', flexDirection: 'column', gap: 8, lineHeight: 1.5 }}
        >
          <p style={{ margin: 0 }}>
            {React.Children.toArray(copy.sentence)}
          </p>
        </div>

        {/* remochi's field, as in the apps; its border goes red on an error. */}
        <Input
          ref={inputRef}
          className="px-privilege-input"
          type="password"
          aria-label={t('Password')}
          placeholder={t('Password')}
          autoComplete="current-password"
          disabled={submitting}
          value={password}
          onKeyDown={onSyncCaps}
          onKeyUp={onSyncCaps}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onPasswordChange(e.target.value)}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            marginRight: 0,
            ...(displayedError ? { borderColor: 'var(--mochi-error, #d34431)' } : {}),
          }}
        />

        {capsLock && (
          <div
            role="status"
            aria-live="polite"
            className="px-privilege-caps"
            data-privilege-caps=""
            style={{
              fontSize: 12,
              fontWeight: 500,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <ArrowBigUpDash size={14} aria-hidden="true" />
            <span>{t('Caps Lock is on')}</span>
          </div>
        )}

        {displayedError && (
          <div
            role="alert"
            className="px-privilege-error"
            data-privilege-error=""
            data-privilege-cooldown={waiting ? 'true' : undefined}
            style={{
              fontSize: 12.5,
              fontWeight: 500,
            }}
          >
            {displayedError}
          </div>
        )}

        {attemptsLeft !== null && !waiting && (
          <div
            data-privilege-attempts=""
            style={{
              fontSize: 12,
              opacity: 0.8,
            }}
          >
            {tn(attemptsLeft, { one: '{count} attempt remaining', other: '{count} attempts remaining' })}
          </div>
        )}
      </MotionSurface>
    </motion.div>
  );
}

/**
 * Overlay password prompt for privilege elevation (`org.pyxis.privilege`).
 * Always rendered in Bloom's overlay above app windows so an app can never
 * read or spoof the user's password inside its own window.
 */
export function PrivilegePromptDialog({
  request,
  onDismiss,
  onAuthenticated,
  suppressed = false,
}: PrivilegePromptDialogProps) {
  const { byId } = useApps();
  const titleId = useId();
  const bodyId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);

  const lockPhase = useSyncExternalStore(subscribeActiveLockPhase, getActiveLockPhase, () => 'off');
  const contextLocked = useContext(PrivilegeLockContext);
  const isLockSuppressed = Boolean(suppressed || contextLocked || lockPhase !== 'off');
  const suppressedRef = useRef(isLockSuppressed);
  useEffect(() => {
    suppressedRef.current = isLockSuppressed;
  }, [isLockSuppressed]);

  const active = Boolean(request) && !isLockSuppressed;

  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null);
  const [retryAtMs, setRetryAtMs] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [capsLock, setCapsLock] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const requestId = request?.requestId ?? null;
  useEffect(() => {
    setPassword('');
    setError(null);
    setSubmitting(false);
    setAttemptsLeft(null);
    setRetryAtMs(null);
    setCapsLock(false);
  }, [requestId]);

  useEffect(() => {
    if (isLockSuppressed) {
      setPassword('');
      setCapsLock(false);
    }
  }, [isLockSuppressed]);

  useEffect(() => {
    if (retryAtMs === null) return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= retryAtMs) {
        setRetryAtMs(null);
        setError(null);
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [retryAtMs]);

  const waiting = retryAtMs !== null && retryAtMs > now;
  const waitSecs = waiting && retryAtMs !== null ? Math.max(0, Math.ceil((retryAtMs - now) / 1000)) : 0;
  const displayedError = waiting ? t('Too many attempts. Try again in {time}', { time: formatWaitCountdown(waitSecs) }) : error;

  const handleCancel = useCallback(async () => {
    if (!active || !request || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const dismissed = await dismissPrivilegePrompt({ requestId: request.requestId, appId: request.appId });
      if (!mountedRef.current) return;
      if (!dismissed) {
        setError(t('Could not close the prompt'));
        return;
      }
      onDismiss?.();
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : t('Could not close the prompt'));
      }
    } finally {
      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  }, [active, request, submitting, onDismiss]);

  const cancelRef = useRef(handleCancel);
  useEffect(() => {
    cancelRef.current = handleCancel;
  });

  const syncCaps = useCallback((e: React.KeyboardEvent | KeyboardEvent) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLock(e.getModifierState('CapsLock'));
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    const modalKey = registerModalLayer(PRIVILEGE_DIALOG_Z_INDEX);
    const form = formRef.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 0);

    const onKeyDown = (e: KeyboardEvent) => {
      syncCaps(e);
      if (!isTopModalLayer(modalKey)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        void cancelRef.current();
      } else if (e.key === 'Tab') {
        const panel = formRef.current;
        if (!panel) return;
        const focusables = getFocusableElements(panel);
        if (focusables.length === 0) return;
        const at = focusables.indexOf(document.activeElement as HTMLElement);
        const next = e.shiftKey
          ? at <= 0
            ? focusables.length - 1
            : at - 1
          : at < 0 || at === focusables.length - 1
            ? 0
            : at + 1;
        e.preventDefault();
        e.stopPropagation();
        focusables[next].focus();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      syncCaps(e);
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      unregisterModalLayer(modalKey);
      if (!suppressedRef.current && previous && previous.isConnected && !form?.contains(previous)) {
        previous.focus();
      }
    };
  }, [active, requestId, syncCaps]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !request || submitting || waiting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await authenticatePrivilege({
        password,
        requestId: request.requestId,
        appId: request.appId,
        ...(request.durationSecs ? { durationSecs: request.durationSecs } : {}),
      });
      if (!mountedRef.current) return;
      if (res.ok) {
        setPassword('');
        setAttemptsLeft(null);
        setRetryAtMs(null);
        onAuthenticated?.();
        return;
      }
      const rawAttemptsLeft = (res as { attemptsLeft?: number }).attemptsLeft ?? res.attempts_left;
      const rawRetryAtMs = (res as { retryAtMs?: number | null }).retryAtMs ?? res.retry_at_ms;
      if (typeof rawAttemptsLeft === 'number') {
        setAttemptsLeft(rawAttemptsLeft);
      }
      const current = Date.now();
      if (typeof rawRetryAtMs === 'number' && rawRetryAtMs > current) {
        setNow(current);
        setRetryAtMs(rawRetryAtMs);
        setError(null);
      } else {
        setRetryAtMs(null);
        // Echo's own text carries counts and milliseconds, which the dialog
        // shows in its own way: words by reason, except where the SDK's
        // sentence is the way out (no password set).
        setError(
          res.reason === 'wrong'
            ? t('Incorrect password')
            : res.reason === 'wait'
              ? t('Too many attempts')
              : res.reason === 'no-password'
                ? res.error
                : t('Could not check the password')
        );
      }
      window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 0);
    } finally {
      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  if (typeof document === 'undefined') return null;
  // Gone at once when the lock comes down: Evo draws the overlay over the
  // lock, so an exit animation would leave the prompt showing on it.
  if (isLockSuppressed) return null;

  // The shell asks as `bloom` (its own root actions go through this dialog
  // too); to the user that is the system, not an app called Bloom.
  const appName = !request
    ? ''
    : SHELL_REQUESTERS.has(request.appId)
      ? 'Pyxis'
      : byId(request.appId)?.name ?? appById(request.appId)?.name ?? request.appName ?? request.appId;
  const durationPhrase = formatDurationPhrase(request?.durationSecs);

  return createPortal(
    <AnimatePresence>
      {active && request && (
        <PrivilegePromptScrim
          key={request.requestId}
          request={request}
          formRef={formRef}
          inputRef={inputRef}
          titleId={titleId}
          bodyId={bodyId}
          appName={appName}
          durationPhrase={durationPhrase}
          password={password}
          submitting={submitting}
          waiting={waiting}
          capsLock={capsLock}
          displayedError={displayedError}
          attemptsLeft={attemptsLeft}
          onPasswordChange={(val) => {
            setPassword(val);
            if (error) setError(null);
          }}
          onSyncCaps={syncCaps}
          onSubmit={handleSubmit}
          onCancel={() => void handleCancel()}
        />
      )}
    </AnimatePresence>,
    document.body
  );
}

export default PrivilegePromptDialog;
