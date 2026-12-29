import { useEffect, useMemo, useState } from 'react';
import { getSessionState, onLockChanged, type SessionState } from './session';

/** An Echo that says nothing must not cost the desktop: Evo waits 12 s for it to paint. */
const KNOWN_LIMIT_MS = 5000;

/**
 * useSessionState
 * ---------------
 * The session as the shell sees it, kept live: `getState` once at mount (so
 * an overlay that restarts while the screen is locked comes up locked), then
 * `LockChanged` for every change. `state` is null until Echo has answered, or
 * with no session service; `locked` is then false.
 *
 * `known` is whether that false can be believed: true once Echo has answered
 * or refused, or after `KNOWN_LIMIT_MS`. The shell draws nothing before it, or
 * one that restarts on a locked screen shows its bars, and the newest
 * notification, until the answer is in.
 *
 * `locked` follows the signals, which are newer than any read: a change
 * heard before the first answer isn't overwritten by it. Each change also
 * re-reads the rest of the state, since the user's name, accent and password
 * flag (what the lock screen draws) and the failure count (reset by an
 * unlock) may have moved.
 */
export function useSessionState(): { state: SessionState | null; locked: boolean; known: boolean } {
  const [session, setSession] = useState<SessionState | null>(null);
  const [locked, setLocked] = useState(false);
  const [known, setKnown] = useState(false);

  useEffect(() => {
    let mounted = true;
    let heardChange = false;

    void getSessionState().then((s) => {
      if (!mounted) return;
      if (s) {
        setSession(s);
        if (!heardChange) setLocked(s.locked);
      }
      setKnown(true);
    });
    const limit = setTimeout(() => setKnown(true), KNOWN_LIMIT_MS);

    const off = onLockChanged((change) => {
      heardChange = true;
      setLocked(change.locked);
      setKnown(true);
      void getSessionState().then((s) => {
        if (mounted && s) setSession(s);
      });
    });
    return () => {
      mounted = false;
      clearTimeout(limit);
      off();
    };
  }, []);

  const state = useMemo(() => (session ? { ...session, locked } : null), [session, locked]);
  return { state, locked, known };
}
