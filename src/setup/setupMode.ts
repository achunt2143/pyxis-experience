import { useSyncExternalStore } from 'react';
import { getSetupMode, type SetupMode, t } from '@pyxis/app-sdk';

/**
 * What Bloom knows of setup, and all it knows (§5.4 of the install/update plan): the mode
 * `org.pyxis.setup.getMode` reports, once, at start. `live` (booted from the install medium)
 * and `first-boot` (an installed system with no account yet) put the Setup app in front of
 * the user; in live mode the launch bar also keeps an "Install Pyxis" entry for after "Try
 * Pyxis". Nothing else of setup reaches the shell.
 */
export const SETUP_APP_ID = 'org.pyxis.setup';

export interface SetupDecision {
  /** Launch the Setup app (maximized, by its manifest) as the shell starts. */
  launchAtStart: boolean;
  /** The app is in the launcher, drawer and search at all. */
  listed: boolean;
  /** The app is pinned to the launch bar. */
  pinned: boolean;
  /** The name to show for it, or null for the registry's. */
  name: string | null;
}

/**
 * The whole policy, as a pure function of the mode. `null` is "not known": the service did not
 * answer (or hasn't yet), which must never put a wizard in front of an installed system.
 */
export function setupDecision(mode: SetupMode | null): SetupDecision {
  switch (mode) {
    case 'live':
      return { launchAtStart: true, listed: true, pinned: true, name: t('Install Pyxis') };
    case 'first-boot':
      return { launchAtStart: true, listed: true, pinned: false, name: t('Welcome to Pyxis') };
    default:
      return { launchAtStart: false, listed: false, pinned: false, name: null };
  }
}

interface Snapshot {
  mode: SetupMode | null;
  /** True once `getMode` has answered, either way. */
  loaded: boolean;
}

let snapshot: Snapshot = { mode: null, loaded: false };
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit(next: Snapshot) {
  snapshot = next;
  listeners.forEach((l) => l());
}

/** Asks once; later callers share the answer. */
export function loadSetupMode(): Promise<void> {
  if (snapshot.loaded) return Promise.resolve();
  inFlight ??= getSetupMode()
    .then((info) => emit({ mode: info?.mode ?? null, loaded: true }))
    .catch(() => emit({ mode: null, loaded: true }))
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  void loadSetupMode();
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => snapshot;

/** The mode, and whether it has been asked yet. */
export function useSetupMode(): Snapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Testing seam. */
export function __resetSetupMode() {
  snapshot = { mode: null, loaded: false };
  inFlight = null;
  listeners.clear();
}
