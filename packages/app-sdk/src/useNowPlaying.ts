import { useEffect, useState } from 'react';
import { getNowPlaying, onNowPlayingChanged, type NowPlaying } from './media';

/** The active player, live; null when nothing is a player. */
export function useNowPlaying(enabled = true): NowPlaying | null {
  const [now, setNow] = useState<NowPlaying | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    // A change heard while the first answer is on its way is the newer of the two.
    let heard = false;
    const off = onNowPlayingChanged((next) => {
      heard = true;
      setNow(next);
    });
    void getNowPlaying().then((first) => {
      if (mounted && !heard) setNow(first);
    });
    return () => {
      mounted = false;
      off();
    };
  }, [enabled]);
  return now;
}
