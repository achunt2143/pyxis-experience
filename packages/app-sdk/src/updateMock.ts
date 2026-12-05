/**
 * A stand-in for echo's update service (echo/src/services/update.rs) for the
 * dev server and tests, so Settings → Updates can be walked through without a
 * device. Reply shapes follow §4.4 of docs/internal/pyxis-install-update-recovery-plan.md
 * (geckos repo); updateContract.test.ts checks them against it.
 *
 * It walks the real sequence on timers: idle → `check` (checking, ~1 s) → an
 * update is available (`UpdateAvailable`) → `download` (downloading, then
 * `UpdateProgress` for download, write and verify) → ready (`UpdateReady`).
 * `check` and `download` answer when they finish, as the service's do, and
 * `getState` in between reports the phase, so a page opened mid-download sees it.
 *
 * Scenarios, picked by `localStorage['pyxis.mock.update']` (reload to switch):
 *   normal      (default) up to date; the check finds 0.7.1
 *   rolled-back 0.7.1 was installed and failed its health check, so 0.7.0 is
 *               back: `rolledBack` is set and the history says so
 *   error       the check can't reach the update server
 * State lives in memory (a reload starts over).
 */
import { safeGetItem } from './safeStorage';

export const MOCK_UPDATE_SCENARIO_KEY = 'pyxis.mock.update';
export type MockUpdateScenario = 'normal' | 'rolled-back' | 'error';

/** Timings, exported so tests can name them. */
export const MOCK_UPDATE_CHECK_MS = 900;
export const MOCK_UPDATE_TICK_MS = 250;
/** Ticks each download phase takes. */
export const MOCK_UPDATE_PHASE_TICKS = { download: 12, write: 4, verify: 2 } as const;

const NEW_VERSION = '0.7.1-alpha7';
const OLD_VERSION = '0.7.0-alpha7';

type Phase = 'idle' | 'checking' | 'downloading' | 'ready' | 'error';
type FanOut = (signal: string, data: unknown, ifaceOverride?: string) => void;
type HistoryEntry = { version: string; at: number; result: 'installed' | 'rolled-back' | 'failed'; detail?: string };

interface MockUpdate {
  scenario: MockUpdateScenario;
  state: Phase;
  progress: number;
  error: string | null;
  lastCheck: number | null;
  available: { version: string; sizeBytes: number; notes: string } | null;
  channel: string;
  currentVersion: string;
  rolledBack: { from: string; to: string; reason: string; at: number } | null;
  history: HistoryEntry[];
  timer: ReturnType<typeof setInterval> | null;
}

const IFACE = 'org.pyxis.update';
const DAY = 24 * 60 * 60 * 1000;

function scenarioFromStorage(): MockUpdateScenario {
  const v = safeGetItem(MOCK_UPDATE_SCENARIO_KEY);
  return v === 'rolled-back' || v === 'error' ? v : 'normal';
}

function fresh(scenario: MockUpdateScenario): MockUpdate {
  const t = Date.now();
  const rolled = scenario === 'rolled-back';
  return {
    scenario,
    state: scenario === 'error' ? 'error' : 'idle',
    progress: 0,
    error: scenario === 'error' ? 'Could not reach the update server (network unreachable).' : null,
    lastCheck: rolled ? t - 3 * 60 * 60 * 1000 : null,
    available: null,
    channel: 'dev',
    currentVersion: OLD_VERSION,
    rolledBack: rolled
      ? { from: NEW_VERSION, to: OLD_VERSION, reason: 'the shell did not draw its first window within 120 seconds', at: t - 3 * 60 * 60 * 1000 }
      : null,
    history: rolled
      ? [
          { version: NEW_VERSION, at: t - 3 * 60 * 60 * 1000, result: 'rolled-back', detail: 'shell: no first paint within 120 s' },
          { version: OLD_VERSION, at: t - 9 * DAY, result: 'installed' },
        ]
      : [{ version: OLD_VERSION, at: t - 9 * DAY, result: 'installed' }],
    timer: null,
  };
}

let mock: MockUpdate | null = null;
const pendingTimeouts = new Set<ReturnType<typeof setTimeout>>();

function model(): MockUpdate {
  mock ??= fresh(scenarioFromStorage());
  return mock;
}

function stopTimers(): void {
  if (mock?.timer) clearInterval(mock.timer);
  if (mock) mock.timer = null;
  for (const t of pendingTimeouts) clearTimeout(t);
  pendingTimeouts.clear();
}

/** Back to the start (tests), in `scenario` or the one in storage; stops anything in flight. */
export function resetMockUpdate(scenario?: MockUpdateScenario): void {
  stopTimers();
  mock = fresh(scenario ?? scenarioFromStorage());
}

const delay = <T>(ms: number, value: () => T): Promise<T> =>
  new Promise((resolve) => {
    const t = setTimeout(() => {
      pendingTimeouts.delete(t);
      resolve(value());
    }, ms);
    pendingTimeouts.add(t);
  });

function snapshot(m: MockUpdate) {
  return {
    current: { version: m.currentVersion, channel: m.channel, slot: m.rolledBack ? 'A' : 'B' },
    available: m.available ? { ...m.available } : null,
    state: m.state,
    progress: m.progress,
    error: m.error,
    lastCheck: m.lastCheck,
    rolledBack: m.rolledBack ? { ...m.rolledBack } : null,
    etcShadowed: [] as string[],
  };
}

function check(m: MockUpdate, fanOut?: FanOut): Promise<unknown> {
  if (m.state === 'checking') return Promise.resolve({ error: 'a check is already running' });
  if (m.state === 'downloading') return Promise.resolve({ error: 'an update is being written' });
  if (m.state === 'ready') return Promise.resolve({ available: m.available ? { ...m.available } : null });
  m.state = 'checking';
  m.error = null;
  return delay(MOCK_UPDATE_CHECK_MS, () => {
    if (m.scenario === 'error') {
      m.state = 'error';
      m.error = 'Could not reach the update server (network unreachable).';
      return { error: m.error };
    }
    m.state = 'idle';
    m.lastCheck = Date.now();
    m.available = {
      version: NEW_VERSION,
      sizeBytes: 412 * 1024 * 1024,
      notes: 'System updates in Settings, a calmer first boot, and fixes to Files and the lock screen.',
    };
    fanOut?.('UpdateAvailable', { version: m.available.version }, IFACE);
    return { available: { ...m.available } };
  });
}

function download(m: MockUpdate, fanOut?: FanOut): Promise<unknown> {
  if (!m.available) return Promise.resolve({ ok: false, error: 'nothing to download' });
  if (m.state === 'downloading') return Promise.resolve({ ok: false, error: 'an update is already being written' });
  if (m.state === 'ready') return Promise.resolve({ ok: true });
  const version = m.available.version;
  m.state = 'downloading';
  m.progress = 0;
  m.error = null;
  const phases = (['download', 'write', 'verify'] as const).flatMap((phase) =>
    Array.from({ length: MOCK_UPDATE_PHASE_TICKS[phase] }, (_, i) => ({
      phase,
      progress: (i + 1) / MOCK_UPDATE_PHASE_TICKS[phase],
    }))
  );
  return new Promise((resolve) => {
    let step = 0;
    m.timer = setInterval(() => {
      const next = phases[step++];
      m.progress = next.progress;
      fanOut?.('UpdateProgress', { phase: next.phase, progress: next.progress }, IFACE);
      if (step < phases.length) return;
      if (m.timer) clearInterval(m.timer);
      m.timer = null;
      m.state = 'ready';
      m.progress = 1;
      m.history = [{ version, at: Date.now(), result: 'installed' }, ...m.history];
      fanOut?.('UpdateReady', { version }, IFACE);
      resolve({ ok: true });
    }, MOCK_UPDATE_TICK_MS);
  });
}

export function mockUpdate(method: string, args: Record<string, unknown>, fanOut?: FanOut): unknown {
  const m = model();
  switch (method) {
    case 'getState':
      return snapshot(m);
    case 'check':
      return check(m, fanOut);
    case 'download':
      return download(m, fanOut);
    case 'getHistory':
      return { entries: m.history.map((e) => ({ ...e })) };
    case 'setChannel': {
      if (args.channel !== 'dev' && args.channel !== 'beta' && args.channel !== 'stable') {
        return { ok: false, error: `unknown channel '${String(args.channel)}'` };
      }
      if (m.channel !== args.channel) {
        m.channel = args.channel;
        // A different channel has its own newest version.
        if (m.state !== 'downloading' && m.state !== 'ready') m.available = null;
      }
      return { ok: true };
    }
    default:
      return { ok: false, error: `mock update service has no '${method}'` };
  }
}
