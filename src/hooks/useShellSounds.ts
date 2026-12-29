import { useEffect, useRef } from 'react';
import { playSystemSound, type BatteryStatus, type SystemSound } from '@pyxis/app-sdk';

type Power = Pick<BatteryStatus, 'present' | 'level' | 'charging' | 'plugged'>;

/** Full or at its limit, a battery on the cable is not one that lost its charger. */
const powered = (battery: Power) => battery.charging || battery.plugged === true;

export function batteryCue(before: Power | null, after: Power | null): SystemSound | undefined {
  if (!before?.present || !after?.present || before.level === null || after.level === null) return;
  if (powered(after)) {
    if (!powered(before)) return 'battery-charging';
    if (before.level < 100 && after.level === 100) return 'battery-done';
  } else {
    if (after.level <= 5 && (before.level > 5 || powered(before))) return 'very-low-battery';
    if (after.level <= 20 && (before.level > 20 || powered(before))) return 'low-battery';
    if (powered(before)) return 'battery-not-charging';
  }
}

// Reuse the status strip's reading. An initial sample or reconnect is silent.
export function useBatterySounds(battery: BatteryStatus | null) {
  const prev = useRef<BatteryStatus | null>(null);
  useEffect(() => {
    const cue = batteryCue(prev.current, battery);
    prev.current = battery;
    if (cue) void playSystemSound(cue);
  }, [battery]);
}

// Only the visible ShellLayer owns these cues: both Bloom windows follow the
// session, so playing from a provider would double them. Window sounds are
// Evo's (evo/src/shell/cues.rs), which times them by the motion it draws.
export function useLockSounds(locked: boolean | undefined) {
  const last = useRef(locked);
  useEffect(() => {
    const before = last.current;
    last.current = locked;
    // The first answer from the session is a sample, not a change.
    if (locked === before || locked === undefined || before === undefined) return;
    void playSystemSound(locked ? 'screen-lock' : 'screen-unlock');
  }, [locked]);
}
