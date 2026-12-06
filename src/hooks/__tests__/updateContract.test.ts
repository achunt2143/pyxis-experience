import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  UPDATE_IFACE,
  UPDATE_METHODS,
  UPDATE_SIGNALS,
  checkForUpdate,
  downloadUpdate,
  echoClient,
  getUpdateHistory,
  getUpdateState,
  onUpdateAvailable,
  onUpdateProgress,
  onUpdateReady,
  onUpdateRolledBack,
  setUpdateChannel,
  updateErrorText,
  type UpdateProgressEvent,
} from '@pyxis/app-sdk';
import {
  MOCK_UPDATE_CHECK_MS,
  MOCK_UPDATE_PHASE_TICKS,
  MOCK_UPDATE_TICK_MS,
  resetMockUpdate,
} from '../../../packages/app-sdk/src/updateMock';

/**
 * Update contract tests: the SDK's `update.ts` and its dev mock against the
 * `org.pyxis.update` contract. The names and reply fields are read out of
 * `echo/src/services/update.rs` when that file exists (so a rename or a new
 * field there fails at the desk), and out of §4.4 of the install/update plan
 * until then. The behaviour checks (a refused call never reads as success, the
 * mock walks idle → … → ready) always run.
 *
 * The geckos checkout is found by walking up from here, so this works from a
 * worktree too; GECKOS_DIR overrides it.
 */

function findGeckos(): string | null {
  const fromEnv = process.env.GECKOS_DIR;
  if (fromEnv && existsSync(resolve(fromEnv, 'echo'))) return fromEnv;
  for (let dir = __dirname; dirname(dir) !== dir; dir = dirname(dir)) {
    const candidate = resolve(dir, 'geckos');
    if (existsSync(resolve(candidate, 'echo/src/services')) || existsSync(resolve(candidate, 'docs/internal'))) {
      return candidate;
    }
  }
  return null;
}

const GECKOS = findGeckos();
const UPDATE_RS = GECKOS ? resolve(GECKOS, 'echo/src/services/update.rs') : '';
const PLAN = GECKOS ? resolve(GECKOS, 'docs/internal/pyxis-install-update-recovery-plan.md') : '';
const haveRust = UPDATE_RS !== '' && existsSync(UPDATE_RS);
const havePlan = PLAN !== '' && existsSync(PLAN);

if (!haveRust) {
  console.warn(
    `[updateContract] ${UPDATE_RS || 'echo/src/services/update.rs'} not found: ` +
      (havePlan ? 'reading the contract from the plan (§4.4) instead.' : 'the plan is missing too, so the source checks are SKIPPED.')
  );
}

// ---------- the plan's §4.4 ----------

/** A shape out of the plan's notation: `{a, b:{c,d?}, e:[{f}]}`. A leaf is null. */
type Shape = { [key: string]: Shape | null };

/** Splits `text` on `sep` outside any bracket or quote. */
function splitTop(text: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') depth--;
    else if (c === sep && depth === 0) {
      parts.push(text.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(text.slice(from));
  return parts.map((p) => p.trim()).filter((p) => p !== '');
}

/** The `{...}` at the start of `text` (to its match), or null when it doesn't start with one. */
function leadingBraces(text: string): string | null {
  const t = text.trim();
  const open = t[0] === '[' ? t.indexOf('{') : 0;
  if (t[0] !== '{' && t[0] !== '[') return null;
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < t.length; i++) {
    if (t[i] === '{') depth++;
    else if (t[i] === '}' && --depth === 0) return t.slice(open, i + 1);
  }
  return null;
}

function parseShape(text: string): Shape {
  const inner = text.trim().slice(1, -1);
  const shape: Shape = {};
  for (const member of splitTop(inner, ',')) {
    const m = /^(\w+)(\?)?\s*(?::\s*([\s\S]*))?$/.exec(member);
    if (!m) throw new Error(`cannot read member '${member}' of ${text}`);
    const value = m[3] === undefined ? null : leadingBraces(m[3]);
    shape[m[1]] = value ? parseShape(value) : null;
  }
  return shape;
}

interface PlanContract {
  methods: Record<string, { reply: Shape }>;
  signals: Record<string, Shape>;
}

function readPlan(): PlanContract {
  const doc = readFileSync(PLAN, 'utf8');
  const start = doc.indexOf('### 4.4 ');
  if (start < 0) throw new Error('§4.4 not found in the plan');
  const end = doc.indexOf('\n### ', start + 1);
  const section = doc.slice(start, end < 0 ? undefined : end);

  const methods: PlanContract['methods'] = {};
  for (const line of section.split('\n')) {
    if (!line.startsWith('| `')) continue;
    const cells = line.split(/(?<!\\)\|/).map((c) => c.trim());
    const name = /^`(\w+)`$/.exec(cells[1])?.[1];
    if (!name) continue;
    const reply = cells[2].split('→')[1]?.replace(/`/g, '').replace(/\\\|/g, '|');
    const braces = reply ? leadingBraces(reply) : null;
    if (!braces) throw new Error(`no reply shape for ${name}`);
    methods[name] = { reply: parseShape(braces) };
  }

  const signals: PlanContract['signals'] = {};
  const signalText = section.slice(section.indexOf('Signals (interface'));
  for (const m of signalText.matchAll(/`(Update\w+) (\{[^}]*\})`/g)) {
    signals[m[1]] = parseShape(m[2].replace(/\\\|/g, '|'));
  }
  return { methods, signals };
}

const plan = havePlan ? readPlan() : null;

const keys = (o: object) => Object.keys(o).sort();
/** Keys the plan marks optional (`detail?`) are not required of every answer. */
const requiredKeys = (shape: Shape, optional: string[] = []) => keys(shape).filter((k) => !optional.includes(k));

// ---------- helpers ----------

const strict = () => vi.spyOn(echoClient, 'callMethodStrict');

async function call(method: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  return (await echoClient.callMethodStrict('update', UPDATE_IFACE, method, args)) as Record<string, unknown>;
}

beforeEach(() => {
  resetMockUpdate('normal');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetMockUpdate('normal');
});

// ---------- the SDK against the contract ----------

describe('the contract (plan §4.4 / update.rs)', () => {
  it.runIf(havePlan)('the plan table parses into the five methods and four signals', () => {
    // Guards the parser: one that silently matched nothing would make every check below vacuous.
    expect(Object.keys(plan!.methods).sort()).toEqual(['check', 'download', 'getHistory', 'getState', 'setChannel']);
    expect(Object.keys(plan!.signals).sort()).toEqual([
      'UpdateAvailable',
      'UpdateProgress',
      'UpdateReady',
      'UpdateRolledBack',
    ]);
    expect(keys(plan!.methods.getState.reply)).toContain('rolledBack');
  });

  it.runIf(havePlan)('the SDK names exactly the plan\'s methods and signals', () => {
    expect(Object.values(UPDATE_METHODS).sort()).toEqual(Object.keys(plan!.methods).sort());
    expect(Object.values(UPDATE_SIGNALS).sort()).toEqual(Object.keys(plan!.signals).sort());
    expect(UPDATE_IFACE).toBe('org.pyxis.update');
  });

  it.runIf(haveRust)('update.rs implements every method, signal and reply field the SDK reads', () => {
    const rust = readFileSync(UPDATE_RS, 'utf8');
    // The method names are registered on the bus in daemon.rs
    // (register_update_handlers), not in update.rs.
    const daemonRs = resolve(GECKOS, 'echo/src/bin/daemon.rs');
    const daemon = existsSync(daemonRs) ? readFileSync(daemonRs, 'utf8') : '';
    const quoted = (name: string) => rust.includes(`"${name}"`);
    for (const method of Object.values(UPDATE_METHODS)) {
      expect(quoted(method) || daemon.includes(`"${method}"`), `update.rs and daemon.rs have no "${method}"`).toBe(true);
    }
    for (const signal of Object.values(UPDATE_SIGNALS)) {
      expect(quoted(signal), `update.rs has no "${signal}" signal`).toBe(true);
    }
    const state = plan?.methods.getState.reply ?? {};
    for (const field of ['current', 'available', 'state', 'progress', 'error', 'lastCheck', 'rolledBack', 'etcShadowed']) {
      expect(field in state || !havePlan, `${field} missing from the plan`).toBe(true);
      expect(quoted(field), `update.rs never writes "${field}"`).toBe(true);
    }
    for (const field of ['sizeBytes', 'notes', 'entries', 'result', 'reason', 'from', 'to']) {
      expect(quoted(field), `update.rs never writes "${field}"`).toBe(true);
    }
  });
});

describe('the dev mock matches the contract', () => {
  it.runIf(havePlan)('getState answers with exactly the plan\'s fields, in every scenario', async () => {
    const want = plan!.methods.getState.reply;
    for (const scenario of ['normal', 'rolled-back', 'error'] as const) {
      resetMockUpdate(scenario);
      const state = await call('getState');
      expect(keys(state), scenario).toEqual(keys(want));
      expect(keys(state.current as object)).toEqual(keys(want.current!));
    }
    resetMockUpdate('rolled-back');
    const rolled = (await call('getState')).rolledBack as object;
    expect(keys(rolled)).toEqual(keys(want.rolledBack!));
  });

  it.runIf(havePlan)('check, download, setChannel and getHistory answer with the plan\'s fields', async () => {
    vi.useFakeTimers();
    const m = plan!.methods;
    const checking = call('check');
    await vi.advanceTimersByTimeAsync(MOCK_UPDATE_CHECK_MS);
    const checked = await checking;
    expect(keys(checked)).toEqual(keys(m.check.reply));
    expect(keys(checked.available as object)).toEqual(keys((await call('getState')).available as object));
    expect(keys((await call('getState')).available as object)).toEqual(keys(m.getState.reply.available!));

    expect(keys(await call('setChannel', { channel: 'beta' }))).toEqual(keys(m.setChannel.reply));
    expect(keys(await call('getHistory'))).toEqual(keys(m.getHistory.reply));
    const entries = ((await call('getHistory')).entries as Array<Record<string, unknown>>);
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) {
      expect(keys(e).filter((k) => k !== 'detail')).toEqual(requiredKeys(m.getHistory.reply.entries!, ['detail']));
      expect(['installed', 'rolled-back', 'failed']).toContain(e.result);
    }
  });

  it('rejects a channel that is not dev, beta or stable', async () => {
    expect(await call('setChannel', { channel: 'nightly' })).toMatchObject({ ok: false });
  });

  it('walks idle → checking → available → downloading → ready, with the signals', async () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    const progress: UpdateProgressEvent[] = [];
    const off = [
      onUpdateAvailable((e) => seen.push(`available ${e.version}`)),
      onUpdateReady((e) => seen.push(`ready ${e.version}`)),
      onUpdateProgress((e) => progress.push(e)),
    ];

    expect(await getUpdateState()).toMatchObject({ state: 'idle', available: null, rolledBack: null });

    const checking = checkForUpdate();
    await vi.advanceTimersByTimeAsync(1);
    expect(await getUpdateState()).toMatchObject({ state: 'checking' });
    await vi.advanceTimersByTimeAsync(MOCK_UPDATE_CHECK_MS);
    const found = await checking;
    expect(found).toMatchObject({ version: expect.any(String), sizeBytes: expect.any(Number) });
    expect(seen).toEqual([`available ${found!.version}`]);
    expect(await getUpdateState()).toMatchObject({ state: 'idle', available: { version: found!.version } });

    const downloading = downloadUpdate();
    await vi.advanceTimersByTimeAsync(MOCK_UPDATE_TICK_MS * 3);
    expect(await getUpdateState()).toMatchObject({ state: 'downloading' });
    const mid = (await getUpdateState())!.progress;
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    await vi.advanceTimersByTimeAsync(MOCK_UPDATE_TICK_MS * 30);
    await downloading;
    expect(await getUpdateState()).toMatchObject({ state: 'ready', progress: 1 });
    expect(seen).toEqual([`available ${found!.version}`, `ready ${found!.version}`]);
    const total = MOCK_UPDATE_PHASE_TICKS.download + MOCK_UPDATE_PHASE_TICKS.write + MOCK_UPDATE_PHASE_TICKS.verify;
    expect(progress).toHaveLength(total);
    expect([...new Set(progress.map((p) => p.phase))]).toEqual(['download', 'write', 'verify']);
    expect(progress.at(-1)).toEqual({ phase: 'verify', progress: 1 });
    off.forEach((f) => f());

    // The finished install is in the history.
    expect((await getUpdateHistory())![0]).toMatchObject({ version: found!.version, result: 'installed' });
  });

  it('carries the rolled-back scenario: rolledBack set, and the history says rolled-back', async () => {
    resetMockUpdate('rolled-back');
    const state = await getUpdateState();
    expect(state?.rolledBack).toMatchObject({ from: expect.any(String), to: state!.current.version, reason: expect.any(String) });
    expect(state!.rolledBack!.reason.length).toBeGreaterThan(5);
    expect((await getUpdateHistory())!.some((e) => e.result === 'rolled-back')).toBe(true);
  });

  it('carries the error scenario: state error with a message, and a check that fails', async () => {
    vi.useFakeTimers();
    resetMockUpdate('error');
    expect(await getUpdateState()).toMatchObject({ state: 'error', error: expect.stringContaining('update server') });
    const checking = checkForUpdate();
    const rejected = expect(checking).rejects.toThrow(/update server/);
    await vi.advanceTimersByTimeAsync(MOCK_UPDATE_CHECK_MS);
    await rejected;
  });
});

// ---------- strict calls: a refusal never reads as success ----------

describe('a refused or held call never falls back to a fake success', () => {
  const dismissed = new Error('Method failed: {"reason":"denied","error":"Cancelled"}');

  it('download rejects when the root-access dialog is dismissed, and says why', async () => {
    strict().mockRejectedValue(dismissed);
    const callMethod = vi.spyOn(echoClient, 'callMethod');
    await expect(downloadUpdate()).rejects.toBe(dismissed);
    expect(updateErrorText(dismissed)).toBe('Cancelled.');
    expect(callMethod).not.toHaveBeenCalled();
  });

  it('download and setChannel reject on {ok:false} and on an answer without ok', async () => {
    strict().mockResolvedValueOnce({ ok: false, error: 'the spare slot is too small' });
    await expect(downloadUpdate()).rejects.toThrow('the spare slot is too small');
    strict().mockResolvedValueOnce({});
    await expect(downloadUpdate()).rejects.toThrow(/download failed/);
    strict().mockResolvedValueOnce(undefined);
    await expect(setUpdateChannel('beta')).rejects.toThrow(/setChannel failed/);
    strict().mockRejectedValueOnce(new Error('Method failed: {"reason":"timeout","error":"x"}'));
    await expect(setUpdateChannel('stable')).rejects.toThrow();
  });

  it('check rejects on an error answer or a bad one, and resolves null when this is the newest', async () => {
    strict().mockResolvedValueOnce({ error: 'metered connection' });
    await expect(checkForUpdate()).rejects.toThrow('metered connection');
    strict().mockResolvedValueOnce(undefined);
    await expect(checkForUpdate()).rejects.toThrow();
    strict().mockResolvedValueOnce({ available: null });
    expect(await checkForUpdate()).toBeNull();
  });

  it('reads answer null, not a made-up state, when there is no service', async () => {
    strict().mockRejectedValue(new Error('no service'));
    expect(await getUpdateState()).toBeNull();
    expect(await getUpdateHistory()).toBeNull();
    strict().mockResolvedValue({ state: 'confused' });
    expect(await getUpdateState()).toBeNull();
  });

  it('calls the contract\'s service, interface and method names with the channel as the body', async () => {
    const spy = strict().mockResolvedValue({ ok: true });
    await setUpdateChannel('beta');
    await downloadUpdate();
    expect(spy.mock.calls).toEqual([
      ['update', 'org.pyxis.update', 'setChannel', { channel: 'beta' }],
      ['update', 'org.pyxis.update', 'download', {}],
    ]);
  });
});

describe('signals', () => {
  it('subscribe on the update interface, and hand over only well-formed payloads', () => {
    let handler: ((data: unknown) => void) | undefined;
    const on = vi.spyOn(echoClient, 'onSignal').mockImplementation((_iface, _signal, cb) => {
      handler = cb as (data: unknown) => void;
      return () => {};
    });
    const rolled: unknown[] = [];
    onUpdateRolledBack((e) => rolled.push(e));
    expect(on).toHaveBeenCalledWith('org.pyxis.update', 'UpdateRolledBack', expect.any(Function));
    handler!({ from: '0.7.1', to: '0.7.0', reason: 'shell: no first paint' });
    expect(rolled).toEqual([{ from: '0.7.1', to: '0.7.0', reason: 'shell: no first paint' }]);

    const progress: unknown[] = [];
    onUpdateProgress((e) => progress.push(e));
    handler!({ phase: 'download', progress: 0.5 });
    handler!({ phase: 'download', progress: 7 });
    handler!({ phase: 'bogus', progress: 0.5 });
    handler!(undefined);
    expect(progress).toEqual([
      { phase: 'download', progress: 0.5 },
      { phase: 'download', progress: 1 },
    ]);
  });
});
