import { useEffect, useRef } from 'react';
import type { SetupMode } from '@pyxis/app-sdk';
import { useApps } from '../hooks/useApps';
import { SETUP_APP_ID, setupDecision, useSetupMode } from './setupMode';

export interface LaunchInputs {
  mode: SetupMode | null;
  /** `getMode` has answered. */
  modeLoaded: boolean;
  /** Nova's list has been read. */
  appsLoaded: boolean;
  /** The Setup app is in Nova's list. */
  appPresent: boolean;
  /** Already launched (or decided not to) in this document. */
  settled: boolean;
}

/**
 * Whether to launch the Setup app now. Waits for both answers; launches once, in a mode that
 * asks for it, when the app exists. An answer of "installed" (or none) settles it for good,
 * so a service that answers late never opens a wizard over a running desktop.
 */
export function setupLaunchVerdict(i: LaunchInputs): 'launch' | 'wait' | 'never' {
  if (i.settled) return 'never';
  if (!i.modeLoaded || !i.appsLoaded) return 'wait';
  if (!setupDecision(i.mode).launchAtStart) return 'never';
  return i.appPresent ? 'launch' : 'wait';
}

/**
 * At start, with the mode `live` or `first-boot`, opens the Setup app through the shell's own
 * launch path (Nova, which gives it its manifest's maximized window). Once per document: in
 * live mode, closing it with "Try Pyxis" must not bring it back.
 */
export function useSetupLaunch(launch: (appId: string, name: string) => void): void {
  const { mode, loaded } = useSetupMode();
  const { byId, loading } = useApps();
  const settled = useRef(false);
  const latest = useRef(launch);
  useEffect(() => {
    latest.current = launch;
  });
  const app = byId(SETUP_APP_ID);
  useEffect(() => {
    const verdict = setupLaunchVerdict({
      mode,
      modeLoaded: loaded,
      appsLoaded: !loading,
      appPresent: app !== undefined,
      settled: settled.current,
    });
    if (verdict === 'wait') return;
    settled.current = true;
    if (verdict === 'launch' && app) latest.current(SETUP_APP_ID, app.name);
  }, [mode, loaded, loading, app]);
}
