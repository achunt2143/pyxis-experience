/**
 * Now playing: what the active player is playing, and the few things the
 * system may ask it to do.
 *
 * This is the shell's side of echo's `org.pyxis.media`
 * (echo/src/services/media.rs). Reading and commanding need `media:control`,
 * a privileged capability. A player's side is `update` and `release`, under
 * the ordinary `media`.
 *
 * Position is not streamed. A player says where it is when something changes,
 * and `positionAt` works out where that has got to.
 */
import { echoClient } from './EchoClient';

export const MEDIA_IFACE = 'org.pyxis.media';
export const MEDIA_SIGNALS = {
  /** `{ nowPlaying: NowPlaying | null }` */
  nowPlayingChanged: 'NowPlayingChanged',
} as const;

export type MediaVerb = 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'stop';

export interface NowPlaying {
  /** The player's app, as the bridge knows it. */
  appId: string;
  title: string;
  artist: string;
  album: string;
  /** A small `data:` image, or null. Echo never passes on a URL. */
  artwork: string | null;
  /** Seconds; null for something with no end, such as a radio station. */
  duration: number | null;
  /** Seconds, as of `updatedAt`. */
  position: number;
  rate: number;
  status: 'playing' | 'paused' | 'stopped';
  /** What this player answers. */
  can: MediaVerb[];
  /** ms since the epoch. */
  updatedAt: number;
}

/** The active player, or null when there is none (or no service to ask). */
export async function getNowPlaying(): Promise<NowPlaying | null> {
  try {
    const res = (await echoClient.callMethod('media', MEDIA_IFACE, 'getNowPlaying', {})) as
      | { nowPlaying?: NowPlaying | null }
      | undefined;
    return res?.nowPlaying ?? null;
  } catch {
    return null;
  }
}

/** Ask the active player to do something. `toggle` is play or pause. False if it was refused. */
export async function mediaCommand(verb: MediaVerb | 'toggle', position?: number): Promise<boolean> {
  try {
    const res = (await echoClient.callMethod('media', MEDIA_IFACE, 'command', { verb, position })) as
      | { success?: boolean }
      | undefined;
    return res?.success ?? false;
  } catch {
    return false;
  }
}

export function onNowPlayingChanged(callback: (now: NowPlaying | null) => void): () => void {
  return echoClient.onSignal(MEDIA_IFACE, MEDIA_SIGNALS.nowPlayingChanged, (data) => {
    callback((data as { nowPlaying?: NowPlaying | null } | undefined)?.nowPlaying ?? null);
  });
}

/** Where `now` has got to at `ms`, in seconds. */
export function positionAt(now: NowPlaying, ms: number): number {
  const elapsed = now.status === 'playing' ? (Math.max(0, ms - now.updatedAt) / 1000) * now.rate : 0;
  const position = now.position + elapsed;
  return now.duration === null ? position : Math.min(position, now.duration);
}
