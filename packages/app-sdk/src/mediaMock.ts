/**
 * A stand-in for echo's media service in the browser: one player, set with
 * `update` as an app would, and changed by `command` as if it had obeyed.
 */
type Player = Record<string, unknown> & { status?: string; position?: number; updatedAt?: number; can?: unknown };

let player: Player | null = null;

export function mockMedia(
  method: string,
  args: Record<string, unknown>,
  fanOut?: (signal: string, data: unknown) => void
): unknown {
  const changed = (next: Player | null) => {
    player = next;
    fanOut?.('NowPlayingChanged', { nowPlaying: player });
    return { success: true };
  };
  switch (method) {
    case 'getNowPlaying':
      return { nowPlaying: player };
    case 'update':
      return changed({
        appId: 'org.pyxis.jukie', title: '', artist: '', album: '', artwork: null, duration: null,
        position: 0, rate: 1, status: 'stopped', can: [], ...args, updatedAt: Date.now(),
      });
    case 'release':
      return changed(null);
    case 'command': {
      if (!player) return { success: false, error: 'nothing is playing' };
      const playing = player.status === 'playing';
      const verb = args.verb === 'toggle' ? (playing ? 'pause' : 'play') : args.verb;
      if (!Array.isArray(player.can) || !player.can.includes(verb)) {
        return { success: false, error: 'the player does not offer that' };
      }
      const now = Date.now();
      const at = Number(player.position ?? 0) + (playing ? (now - Number(player.updatedAt ?? now)) / 1000 : 0);
      if (verb === 'play') return changed({ ...player, position: at, status: 'playing', updatedAt: now });
      if (verb === 'pause' || verb === 'stop') return changed({ ...player, position: at, status: 'paused', updatedAt: now });
      if (verb === 'seek') return changed({ ...player, position: Number(args.position ?? 0), updatedAt: now });
      return changed({ ...player, position: 0, updatedAt: now });
    }
    default:
      return { success: false, error: `mock media service has no '${method}'` };
  }
}
