/**
 * Updates: what `org.pyxis.update` says (the SDK's `UpdateState`) turned into
 * what the page shows. Pure, so the wording and the state machine are tested
 * without mounting anything.
 */
import { t } from '@pyxis/app-sdk';
import type { RolledBack, UpdateChannel, UpdateHistoryEntry, UpdateState } from '@pyxis/app-sdk';
import { formatBytes } from './about';

/**
 * What `data-update-state` carries. `asking` is the first read; `unavailable`
 * is no update service (a dev build with no Echo); `available` is the service's
 * `idle` with a newer version found.
 */
export type UpdatePageState =
  | 'asking'
  | 'unavailable'
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'error';

/** A call this page is waiting on: `check` and `download` answer when they finish. */
export type PendingOp = '' | 'checking' | 'downloading';

/** `info`: undefined while asking, null when the service didn't answer. */
export function pageState(info: UpdateState | null | undefined, op: PendingOp): UpdatePageState {
  if (info === undefined) return 'asking';
  if (info === null) return 'unavailable';
  if (op !== '') return op;
  if (info.state === 'idle') return info.available ? 'available' : 'idle';
  return info.state;
}

export const CHANNELS: ReadonlyArray<{ id: UpdateChannel; label: string; hint: string }> = [
  { id: 'stable', label: t('Stable'), hint: t('Most tested') },
  { id: 'beta', label: t('Beta'), hint: t('Ahead of stable') },
  { id: 'dev', label: t('Dev'), hint: t('Every build; may break') },
];

export function channelLabel(channel: string): string {
  return CHANNELS.find((c) => c.id === channel)?.label ?? (channel || 'Unknown');
}

const PHASE_WORD = { download: 'Downloading', write: 'Installing', verify: 'Verifying' } as const;
export type ProgressPhase = keyof typeof PHASE_WORD;

/** "Downloading… 40%". `phase` is null when the page joined mid-way and has only the number. */
export function progressText(phase: ProgressPhase | null, progress: number): string {
  return `${phase ? PHASE_WORD[phase] : 'Installing'}… ${percent(progress)}%`;
}

export function percent(progress: number): number {
  return Math.round(Math.min(1, Math.max(0, progress)) * 100);
}

/** "Just now", "12 min ago", "3 h ago", else the date. */
export function whenText(ms: number | null, now: number): string {
  if (ms === null || ms <= 0) return 'Never';
  const ago = now - ms;
  if (ago < 60_000) return t('Just now');
  if (ago < 60 * 60_000) return `${Math.floor(ago / 60_000)} min ago`;
  if (ago < 24 * 60 * 60_000) return `${Math.floor(ago / (60 * 60_000))} h ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** The headline under the version: one sentence for the state. */
export function headline(state: UpdatePageState, info: UpdateState | null | undefined): string {
  const next = info?.available?.version ?? '';
  switch (state) {
    case 'asking':
      return 'Loading…';
    case 'unavailable':
      return t('The update service didn’t answer.');
    case 'idle':
      return t('Up to date');
    case 'checking':
      return t('Checking for updates…');
    case 'available':
      return `Pyxis ${next} is available.`;
    case 'downloading':
      return t('Installing Pyxis {next}…', { next });
    case 'ready':
      return `Pyxis ${next} is ready.`;
    case 'error':
      return t('The last check didn’t finish.');
  }
}

/** "Pyxis went back to 0.7.0 because <reason>." */
export function rolledBackText(rb: RolledBack): string {
  const reason = rb.reason.trim().replace(/[.\s]+$/, '');
  const back = rb.to ? t('Pyxis went back to {to}', { to: rb.to }) : t('Pyxis went back to the previous version');
  return `${back} because ${reason || 'the new version didn’t start properly'}.`;
}

export function rolledBackDetail(rb: RolledBack): string {
  return `${rb.from ? `${rb.from} didn’t start. ` : ''}Your files and settings are unchanged.`;
}

const RESULT_WORD: Record<UpdateHistoryEntry['result'], string> = {
  installed: 'Installed',
  'rolled-back': t('Rolled back'),
  failed: 'Failed',
};

export interface HistoryRow {
  key: string;
  label: string;
  text: string;
  result: UpdateHistoryEntry['result'];
  detail?: string;
}

/** Newest first. */
export function historyRows(entries: readonly UpdateHistoryEntry[] | null, now: number): HistoryRow[] {
  return [...(entries ?? [])]
    .sort((a, b) => b.at - a.at)
    .map((e, i) => ({
      key: `${e.version}@${e.at}#${i}`,
      label: e.version,
      text: `${RESULT_WORD[e.result]} · ${whenText(e.at, now)}`,
      result: e.result,
      ...(e.detail ? { detail: e.detail } : {}),
    }));
}

/** "412 MB", or '' when the channel gave no size. */
export function sizeText(bytes: number | null | undefined): string {
  return typeof bytes === 'number' && bytes > 0 ? formatBytes(bytes) : '';
}

/** The power dialog's words when it is asking about restarting into an update. */
export const RESTART_COPY = {
  title: t('Restart to update?'),
  confirm: 'Restart',
  body: t('Open apps will close. If the new version doesn’t start, Pyxis goes back to this one.'),
} as const;
