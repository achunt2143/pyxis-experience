/**
 * System updates: Echo's `org.pyxis.update` (echo/src/services/update.rs;
 * the contract is §4.4 of docs/internal/pyxis-install-update-recovery-plan.md
 * in the geckos repo). The service drives `systemd-sysupdate`: it checks a
 * channel, writes the new version into the spare slot and sets it to boot with
 * three tries. Whether the new version then stays is decided at the next boot
 * by the health check; if it fails the old version boots again and the next
 * `getState` carries `rolledBack`.
 *
 * Every method needs `system:update`, which only Settings holds. `download`
 * and `setChannel` are held for the root-access dialog (action `system.update`,
 * ask every time), so they go through `callMethodStrict`: a dismissed dialog,
 * a missing password or an error rejects, and nothing here falls back to the
 * dev mock and reports an update that was never written. The caller shows
 * `updateErrorText(err)`.
 *
 * Restart is not here: it is the existing `powerCall('reboot')`.
 */
import { t } from './words';
import { echoClient } from './EchoClient';
import { installErrorText } from './useInstaller';

export const UPDATE_IFACE = 'org.pyxis.update';
const UPDATE_SERVICE = 'update';

/** The service's methods, as the plan's table names them. */
export const UPDATE_METHODS = {
  getState: 'getState',
  check: 'check',
  download: 'download',
  getHistory: 'getHistory',
  setChannel: 'setChannel',
} as const;

export const UPDATE_SIGNALS = {
  /** `{ version }` */
  available: 'UpdateAvailable',
  /** `{ phase: 'download' | 'write' | 'verify', progress: 0..1 }` */
  progress: 'UpdateProgress',
  /** `{ version }`: the slot is written and set to boot. */
  ready: 'UpdateReady',
  /** `{ from, to, reason }` */
  rolledBack: 'UpdateRolledBack',
} as const;

export const UPDATE_CHANNELS = ['dev', 'beta', 'stable'] as const;
export type UpdateChannel = (typeof UPDATE_CHANNELS)[number];

export const isUpdateChannel = (value: unknown): value is UpdateChannel =>
  UPDATE_CHANNELS.some((c) => c === value);

/** What the service is doing. `ready`: written and waiting for a restart. */
export type UpdatePhase = 'idle' | 'checking' | 'downloading' | 'ready' | 'error';

const UPDATE_PHASES: readonly UpdatePhase[] = ['idle', 'checking', 'downloading', 'ready', 'error'];

export interface AvailableUpdate {
  version: string;
  /** null when the channel didn't say. */
  sizeBytes: number | null;
  notes: string;
}

export interface RolledBack {
  /** The version that failed its health check. */
  from: string;
  /** The version that is running again. */
  to: string;
  /** Why, in words (the failed checks, `echo`, `evo` or `shell`, and the detail). */
  reason: string;
  /** Epoch ms. */
  at: number;
}

export interface UpdateState {
  current: { version: string; channel: string; slot: string };
  available: AvailableUpdate | null;
  state: UpdatePhase;
  /** 0..1, for the phase the service is in. */
  progress: number;
  error: string | null;
  /** Epoch ms of the last completed check. */
  lastCheck: number | null;
  rolledBack: RolledBack | null;
  /** Files under /etc a package would have changed but the user's own copy hides. */
  etcShadowed: string[];
}

export interface UpdateHistoryEntry {
  version: string;
  /** Epoch ms. */
  at: number;
  result: 'installed' | 'rolled-back' | 'failed';
  detail?: string;
}

export interface UpdateProgressEvent {
  phase: 'download' | 'write' | 'verify';
  progress: number;
}

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function parseAvailable(v: unknown): AvailableUpdate | null {
  const a = v as Partial<Record<keyof AvailableUpdate, unknown>> | null | undefined;
  if (!a || typeof a !== 'object' || typeof a.version !== 'string' || a.version === '') return null;
  return { version: a.version, sizeBytes: num(a.sizeBytes), notes: str(a.notes) };
}

function parseRolledBack(v: unknown): RolledBack | null {
  const r = v as Partial<Record<keyof RolledBack, unknown>> | null | undefined;
  if (!r || typeof r !== 'object') return null;
  return { from: str(r.from), to: str(r.to), reason: str(r.reason), at: num(r.at) ?? 0 };
}

/** The reply as an `UpdateState`, or null when it isn't one (no service, or an answer without a state). */
export function parseUpdateState(res: unknown): UpdateState | null {
  const r = res as Partial<Record<keyof UpdateState, unknown>> | null | undefined;
  if (!r || typeof r !== 'object') return null;
  const phase = UPDATE_PHASES.find((p) => p === r.state);
  if (!phase) return null;
  const cur = (r.current ?? {}) as Partial<Record<keyof UpdateState['current'], unknown>>;
  const progress = num(r.progress) ?? 0;
  return {
    current: { version: str(cur.version), channel: str(cur.channel), slot: str(cur.slot) },
    available: parseAvailable(r.available),
    state: phase,
    progress: Math.min(1, Math.max(0, progress)),
    error: typeof r.error === 'string' && r.error !== '' ? r.error : null,
    lastCheck: num(r.lastCheck),
    rolledBack: parseRolledBack(r.rolledBack),
    etcShadowed: Array.isArray(r.etcShadowed) ? r.etcShadowed.filter((p): p is string => typeof p === 'string') : [],
  };
}

/** A failure in words: a refused root-access dialog ("Cancelled."), a timeout, or the service's own message. */
export function updateErrorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const text = installErrorText(raw);
  // The bridge wraps the service's error as `Method failed: <text>`.
  return text.replace(/^Method failed:\s*/, '').trim() || t('Update failed.');
}

/** The service's answer to a call that must succeed: `{ok: true}`, else it throws the service's error text. */
function requireOk(res: unknown, what: string): void {
  const r = res as { ok?: unknown; error?: unknown } | null | undefined;
  if (r?.ok === true) return;
  throw new Error(typeof r?.error === 'string' && r.error !== '' ? r.error : `${what} failed`);
}

/** null when there is no update service to ask (or it didn't answer with a state). */
export async function getUpdateState(): Promise<UpdateState | null> {
  try {
    return parseUpdateState(
      await echoClient.callMethodStrict(UPDATE_SERVICE, UPDATE_IFACE, UPDATE_METHODS.getState, {})
    );
  } catch {
    return null;
  }
}

/**
 * Ask the channel for a newer version. Resolves to it, or null when this is the
 * newest. Rejects when the check couldn't run (offline, metered link, no service).
 */
export async function checkForUpdate(): Promise<AvailableUpdate | null> {
  const res = (await echoClient.callMethodStrict(UPDATE_SERVICE, UPDATE_IFACE, UPDATE_METHODS.check, {})) as
    | { available?: unknown; error?: unknown }
    | undefined;
  if (res && typeof res.error === 'string' && res.error !== '') throw new Error(res.error);
  if (!res || !('available' in res)) throw new Error('check failed');
  return parseAvailable(res.available);
}

/**
 * Write the available version into the spare slot and set it to boot next
 * (held for the root-access dialog). Resolves once it is written; `UpdateReady`
 * follows. Rejects when the dialog is dismissed or times out, or the write fails.
 */
export async function downloadUpdate(): Promise<void> {
  requireOk(await echoClient.callMethodStrict(UPDATE_SERVICE, UPDATE_IFACE, UPDATE_METHODS.download, {}), 'download');
}

/** Past installs, rollbacks and failures; null when the service didn't answer. */
export async function getUpdateHistory(): Promise<UpdateHistoryEntry[] | null> {
  try {
    const res = (await echoClient.callMethodStrict(UPDATE_SERVICE, UPDATE_IFACE, UPDATE_METHODS.getHistory, {})) as
      | { entries?: unknown }
      | undefined;
    if (!Array.isArray(res?.entries)) return null;
    return res.entries.flatMap((e): UpdateHistoryEntry[] => {
      const entry = e as Partial<Record<keyof UpdateHistoryEntry, unknown>> | null;
      const result = entry?.result;
      if (!entry || typeof entry.version !== 'string') return [];
      if (result !== 'installed' && result !== 'rolled-back' && result !== 'failed') return [];
      return [
        {
          version: entry.version,
          at: num(entry.at) ?? 0,
          result,
          ...(typeof entry.detail === 'string' && entry.detail !== '' ? { detail: entry.detail } : {}),
        },
      ];
    });
  } catch {
    return null;
  }
}

/** Follow `channel` from the next check on (held for the root-access dialog). Rejects when refused. */
export async function setUpdateChannel(channel: UpdateChannel): Promise<void> {
  requireOk(
    await echoClient.callMethodStrict(UPDATE_SERVICE, UPDATE_IFACE, UPDATE_METHODS.setChannel, { channel }),
    'setChannel'
  );
}

export function onUpdateAvailable(callback: (info: { version: string }) => void): () => void {
  return echoClient.onSignal(UPDATE_IFACE, UPDATE_SIGNALS.available, (data) => {
    const version = (data as { version?: unknown } | undefined)?.version;
    if (typeof version === 'string') callback({ version });
  });
}

export function onUpdateProgress(callback: (event: UpdateProgressEvent) => void): () => void {
  return echoClient.onSignal(UPDATE_IFACE, UPDATE_SIGNALS.progress, (data) => {
    const d = data as { phase?: unknown; progress?: unknown } | undefined;
    const progress = num(d?.progress);
    if ((d?.phase === 'download' || d?.phase === 'write' || d?.phase === 'verify') && progress !== null) {
      callback({ phase: d.phase, progress: Math.min(1, Math.max(0, progress)) });
    }
  });
}

export function onUpdateReady(callback: (info: { version: string }) => void): () => void {
  return echoClient.onSignal(UPDATE_IFACE, UPDATE_SIGNALS.ready, (data) => {
    const version = (data as { version?: unknown } | undefined)?.version;
    if (typeof version === 'string') callback({ version });
  });
}

export function onUpdateRolledBack(callback: (info: { from: string; to: string; reason: string }) => void): () => void {
  return echoClient.onSignal(UPDATE_IFACE, UPDATE_SIGNALS.rolledBack, (data) => {
    const d = data as { from?: unknown; to?: unknown; reason?: unknown } | undefined;
    callback({ from: str(d?.from), to: str(d?.to), reason: str(d?.reason) });
  });
}
