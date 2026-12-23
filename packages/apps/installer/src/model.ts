// Pure helpers for the Installer: no Duyo here, so they unit-test and every view can share them.
import { t, tn, type InstallPhase, type InstallProgress, type PackageInfo } from '@pyxis/app-sdk';

/** The steps of an install, in order, as the Install panel lists them. */
export const STEPS = ['verifying', 'installing', 'registering'] as const;
export type Step = (typeof STEPS)[number];

export function isInstallingPhase(phase: InstallPhase | undefined): boolean {
  return (STEPS as readonly (InstallPhase | undefined)[]).includes(phase);
}

export type StepState = 'done' | 'running' | 'waiting' | 'failed';
export interface StepRow {
  phase: Step;
  state: StepState;
  message: string;
}

/**
 * Where each step of the install stands. `seen` is the message each phase came with: the SDK
 * keeps only the latest, and a failure doesn't say which step it stopped, so the furthest step
 * seen is the one that failed.
 */
export function stepRows(progress: InstallProgress, seen: ReadonlyMap<InstallPhase, string>): StepRow[] {
  const reached = STEPS.reduce((far, step, i) => (seen.has(step) || progress.phase === step ? i : far), 0);
  return STEPS.map((phase, i) => {
    let state: StepState = 'waiting';
    if (progress.phase === 'done' || i < reached) state = 'done';
    else if (i === reached && progress.phase === 'failed') state = 'failed';
    else if (i === reached && isInstallingPhase(progress.phase)) state = 'running';
    return { phase, state, message: seen.get(phase) ?? '' };
  });
}

export function stepName(step: Step): string {
  return { verifying: t('Check'), installing: t('Install'), registering: t('Add to the launcher') }[step];
}

export function stepWord(state: StepState): string {
  return { done: t('Done'), running: t('Running'), waiting: t('Waiting'), failed: t('Failed') }[state];
}

/** Progress bar fill: a finished step is a third. A failure keeps the fill it had reached. */
export function percentOf(rows: StepRow[]): number {
  const done = rows.filter((r) => r.state === 'done').length;
  const running = rows.some((r) => r.state === 'running') ? 0.5 : 0;
  return Math.round(((done + running) / rows.length) * 100);
}

export function formatSize(bytes: number): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.\-+]/).map((n) => parseInt(n, 10) || 0);
  const pb = b.split(/[.\-+]/).map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

export type UpgradeKind = 'upgrade' | 'downgrade' | 'reinstall';

/** What installing `selected` would do to the copy that is already there, or null if none. */
export function upgradeKindOf(selected: PackageInfo | null): UpgradeKind | null {
  if (!selected?.installed || !selected.installedVersion) return null;
  const cmp = compareVersions(selected.version, selected.installedVersion);
  if (cmp > 0) return 'upgrade';
  if (cmp < 0) return 'downgrade';
  return 'reinstall';
}

/** What the install button says. */
export function actionWord(pkg: PackageInfo | null): string {
  switch (upgradeKindOf(pkg)) {
    case 'upgrade':
      return t('Update');
    case 'downgrade':
      return t('Install older');
    case 'reinstall':
      return t('Reinstall');
    default:
      return t('Install');
  }
}

export function nameOf(pkg: PackageInfo): string {
  return pkg.title ?? pkg.package;
}

/** Who made it: the vendor, or the maintainer without the email address. */
export function makerOf(pkg: PackageInfo): string {
  return pkg.vendor ?? pkg.maintainer.replace(/\s*<[^>]*>\s*$/, '');
}

const isInstalled = (p: PackageInfo) => p.installed || Boolean(p.installedVersion);

/** The Packages panel's two lists, both narrowed by the search. */
export function listSections(packages: PackageInfo[], query: string): { available: PackageInfo[]; installed: PackageInfo[] } {
  const q = query.trim().toLowerCase();
  const found = q
    ? packages.filter((p) => [p.package, p.title, p.vendor, p.description].some((s) => s?.toLowerCase().includes(q)))
    : packages;
  return { available: found.filter((p) => !isInstalled(p)), installed: found.filter(isInstalled) };
}

export function summary(packages: PackageInfo[]): string {
  const found = tn(packages.length, { one: '{count} package', other: '{count} packages' });
  const installed = packages.filter(isInstalled).length;
  return installed ? `${found} · ${t('{count} installed', { count: installed })}` : found;
}

/** "1.0.0 · Example Corp": the version that is there now, for an installed one. */
export function rowCaption(pkg: PackageInfo): string {
  return [pkg.installedVersion ?? pkg.version, makerOf(pkg)].filter(Boolean).join(' · ');
}

/** What the file offers over the installed copy, or nothing. */
export function rowState(pkg: PackageInfo): string {
  switch (upgradeKindOf(pkg)) {
    case 'upgrade':
      return t('Update {version}', { version: pkg.version });
    case 'downgrade':
      return t('Older {version}', { version: pkg.version });
    default:
      return '';
  }
}

export interface PermissionLine {
  name: string;
  allowed: boolean;
}

/**
 * A permission a package asks for, in words, and whether it gets it. This follows
 * `appinfo_permission_to_capability` in nova.rs: an installed package is given the ordinary
 * permissions; the ones kept for the system's own apps, and those nothing enforces yet, are not.
 */
export function permissionLine(permission: string): PermissionLine {
  const id = permission.replace(':', '.');
  const given: Record<string, string> = {
    'filesystem.read': t('Read its own files'),
    'filesystem.write': t('Save its own files'),
    notifications: t('Show notifications'),
    power: t('Sleep, restart and shut down'),
    audio: t('Change the volume'),
    media: t('Show what it’s playing'),
    network: t('See network connections'),
    'network.read': t('See network connections'),
    browser: t('Open web pages in Vela'),
  };
  if (given[id]) return { name: given[id], allowed: true };
  const withheld: Record<string, string> = {
    'network.manage': t('Change network connections'),
    'media.control': t('Control what’s playing'),
    'notifications.manage': t('Read every notification'),
    'appmanager.install': t('Install apps'),
    'appmanager.manage': t('Manage apps'),
    'settings.write': t('Change settings'),
    'windows.manage': t('Control windows'),
    terminal: t('Run commands'),
    'filesystem.user': t('Read and change your files'),
    'filesystem.system': t('Read system files'),
    'filesystem.apps': t('Read other apps’ files'),
    'system.update': t('Update Pyxis'),
    'system.setup': t('Install Pyxis'),
    camera: t('Use the camera'),
    microphone: t('Use the microphone'),
    location: t('Know your location'),
    bluetooth: t('Use Bluetooth'),
    background: t('Run in the background'),
    ipc: t('Talk to system services'),
  };
  return { name: withheld[id] ?? permission, allowed: false };
}

/** "01": how the rows are numbered, as the Terminal's are. */
export function sequenceNumber(index: number): string {
  return String(index + 1).padStart(2, '0');
}
