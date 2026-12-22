/**
 * Installing Pyxis, and the first-boot account step: Echo's `org.pyxis.setup`
 * (echo/src/services/setup.rs; the contract is §5.2 of
 * docs/internal/pyxis-install-update-recovery-plan.md in the geckos repo).
 *
 * `getMode` says what this boot is: `live` (booted from the install medium),
 * `first-boot` (an installed system with no account yet) or `installed`.
 * `install` (live only) writes a disk and answers at once; the work reports by
 * `SetupProgress` and `SetupFinished`. `createAccount` (first-boot only) makes
 * the account on the running system; the page then restarts the machine.
 *
 * Every method needs `system:setup`, which only the Setup app holds. All calls
 * are strict: a refusal or an error rejects, and nothing here falls back to
 * the dev mock and reports a disk that was never written. The caller shows
 * `setupErrorText(err)`.
 *
 * Secrets: the account password and the disk passphrase pass through `install`
 * and `createAccount` only. Never log them, here or in an error message.
 */
import { t } from './words';
import { echoClient } from './EchoClient';
import { installErrorText } from './useInstaller';

export const SETUP_IFACE = 'org.pyxis.setup';
const SETUP_SERVICE = 'setup';

export const SETUP_METHODS = {
  getMode: 'getMode',
  listDisks: 'listDisks',
  listKeyboards: 'listKeyboards',
  listLanguages: 'listLanguages',
  install: 'install',
  createAccount: 'createAccount',
} as const;

export const SETUP_SIGNALS = {
  /** `{ step, progress }` */
  progress: 'SetupProgress',
  /** `{ ok, error }` */
  finished: 'SetupFinished',
} as const;

export type SetupMode = 'live' | 'first-boot' | 'installed';
export const SETUP_MODES: readonly SetupMode[] = ['live', 'first-boot', 'installed'];

/** The install's steps, in the order they run. */
export const SETUP_STEPS = ['checking', 'partitioning', 'encrypting', 'writing', 'bootloader', 'account', 'finishing'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export interface SetupModeInfo {
  mode: SetupMode;
  version: string;
}

export interface SetupDisk {
  /** Stable across boots; a page never sees a device path. */
  id: string;
  model: string;
  vendor: string;
  sizeBytes: number;
  removable: boolean;
  /** The disk Pyxis is running from: it can't be the target. */
  bootMedium: boolean;
  transport: string;
  /** Under 16 GiB. */
  tooSmall: boolean;
}

export interface SetupChoice {
  id: string;
  name: string;
}

export interface SetupAccount {
  name: string;
  fullName: string;
  password: string;
}

export interface SetupInstallRequest {
  diskId: string;
  /** The disk's model, typed by the user. */
  confirm: string;
  account: SetupAccount;
  timezone: string;
  keyboard: string;
  language: string;
  encryption: { passphrase: string } | null;
}

export interface SetupFirstBootRequest {
  account: SetupAccount;
  timezone: string;
  keyboard: string;
  language: string;
}

export interface SetupProgressEvent {
  step: SetupStep;
  /** 0..1 overall. */
  progress: number;
}

export interface SetupFinishedEvent {
  ok: boolean;
  /** A sentence for the user when `ok` is false. */
  error: string;
}

/** The smallest disk the service accepts (it flags the rest `tooSmall`). */
export const SETUP_MIN_DISK_BYTES = 16 * 1024 ** 3;

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function isSetupMode(v: unknown): v is SetupMode {
  return SETUP_MODES.some((m) => m === v);
}

export function isSetupStep(v: unknown): v is SetupStep {
  return SETUP_STEPS.some((s) => s === v);
}

/** A failure in words: a refusal from the service, or a plain failure. */
export function setupErrorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const text = installErrorText(raw);
  return text.replace(/^Method failed:\s*/, '').trim() || t('Installation failed.');
}

async function call(method: string, args: Record<string, unknown> = {}): Promise<unknown> {
  return echoClient.callMethodStrict(SETUP_SERVICE, SETUP_IFACE, method, args);
}

/** `{ok: true, ...}` or throws the service's error text. */
function requireOk<T extends { ok?: unknown; error?: unknown }>(res: unknown, what: string): T {
  const r = res as T | null | undefined;
  if (r?.ok === true) return r;
  throw new Error(typeof r?.error === 'string' && r.error !== '' ? r.error : `${what} failed`);
}

export function parseSetupMode(res: unknown): SetupModeInfo | null {
  const r = res as { mode?: unknown; version?: unknown } | null | undefined;
  if (!r || typeof r !== 'object' || !isSetupMode(r.mode)) return null;
  return { mode: r.mode, version: str(r.version) };
}

/**
 * What this boot is. null when there is no setup service to ask (Bloom then
 * treats the machine as installed, so a missing service never traps a session
 * in a wizard).
 */
export async function getSetupMode(): Promise<SetupModeInfo | null> {
  try {
    return parseSetupMode(await call(SETUP_METHODS.getMode));
  } catch {
    return null;
  }
}

export function parseDisks(res: unknown): SetupDisk[] {
  const list = (res as { disks?: unknown } | null | undefined)?.disks;
  if (!Array.isArray(list)) return [];
  return list.flatMap((d): SetupDisk[] => {
    const e = d as Partial<Record<keyof SetupDisk, unknown>> | null;
    if (!e || typeof e.id !== 'string' || e.id === '') return [];
    const sizeBytes = num(e.sizeBytes) ?? 0;
    return [
      {
        id: e.id,
        model: str(e.model),
        vendor: str(e.vendor),
        sizeBytes,
        removable: e.removable === true,
        bootMedium: e.bootMedium === true,
        transport: str(e.transport),
        tooSmall: e.tooSmall === true || sizeBytes < SETUP_MIN_DISK_BYTES,
      },
    ];
  });
}

/** Rejects when the service can't list (the page says so and offers a retry). */
export async function listSetupDisks(): Promise<SetupDisk[]> {
  return parseDisks(await call(SETUP_METHODS.listDisks));
}

function parseChoices(list: unknown): SetupChoice[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((c): SetupChoice[] => {
    const e = c as { id?: unknown; name?: unknown } | null;
    return e && typeof e.id === 'string' && e.id !== '' ? [{ id: e.id, name: str(e.name, e.id) }] : [];
  });
}

export async function listSetupKeyboards(): Promise<SetupChoice[]> {
  return parseChoices(((await call(SETUP_METHODS.listKeyboards)) as { layouts?: unknown } | undefined)?.layouts);
}

export async function listSetupLanguages(): Promise<SetupChoice[]> {
  return parseChoices(((await call(SETUP_METHODS.listLanguages)) as { languages?: unknown } | undefined)?.languages);
}

/**
 * Start the install (live mode). Resolves once the service has accepted it;
 * `SetupProgress` and `SetupFinished` follow. Rejects with the service's reason
 * (wrong confirmation, boot medium, too small, bad user name, …).
 */
export async function startInstall(request: SetupInstallRequest): Promise<void> {
  requireOk(await call(SETUP_METHODS.install, { ...request }), 'install');
}

/** First boot: make the account. Resolves when it is made; the caller then restarts. */
export async function createFirstBootAccount(request: SetupFirstBootRequest): Promise<void> {
  requireOk(await call(SETUP_METHODS.createAccount, { ...request }), 'createAccount');
}

/**
 * The user name the Account page proposes from a full name: lower case, ASCII
 * letters and digits, starting with a letter, 32 characters at most
 * (the service's rule is `^[a-z_][a-z0-9_-]{0,31}$`).
 */
export function deriveUserName(fullName: string): string {
  const first = fullName
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .split(/\s+/)[0] ?? '';
  const clean = first.replace(/[^a-z0-9_-]/g, '').replace(/^[^a-z_]+/, '');
  return clean.slice(0, 32);
}

export const USER_NAME_PATTERN = /^[a-z_][a-z0-9_-]{0,31}$/;

export function onSetupProgress(callback: (event: SetupProgressEvent) => void): () => void {
  return echoClient.onSignal(SETUP_IFACE, SETUP_SIGNALS.progress, (data) => {
    const d = data as { step?: unknown; progress?: unknown } | undefined;
    const progress = num(d?.progress);
    if (isSetupStep(d?.step) && progress !== null) {
      callback({ step: d.step, progress: Math.min(1, Math.max(0, progress)) });
    }
  });
}

export function onSetupFinished(callback: (event: SetupFinishedEvent) => void): () => void {
  return echoClient.onSignal(SETUP_IFACE, SETUP_SIGNALS.finished, (data) => {
    const d = data as { ok?: unknown; error?: unknown } | undefined;
    callback({ ok: d?.ok === true, error: str(d?.error) });
  });
}
