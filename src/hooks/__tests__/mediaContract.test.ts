import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MEDIA_IFACE, MEDIA_SIGNALS, echoClient, getNowPlaying, mediaCommand, onNowPlayingChanged, positionAt, type NowPlaying,
} from '@pyxis/app-sdk';

/** The SDK's now playing and its mock against echo's media service, read from its Rust source. */
const root = resolve(__dirname, '../../../../geckos');
const read = (path: string) => readFileSync(resolve(root, path), 'utf8');
const have = existsSync(resolve(root, 'echo/src/services/media.rs'));

const song = {
  status: 'playing', title: 'Velvet Song', artist: 'Aurora Lane', album: 'Orbit Hours', duration: 200, position: 10,
  can: ['play', 'pause', 'next', 'previous', 'seek'],
};
const update = (body: object) => echoClient.callMethod('media', MEDIA_IFACE, 'update', body as Record<string, unknown>);

describe('now playing', () => {
  it.runIf(have)('carries exactly the fields media.rs serializes, on the signal it emits', async () => {
    const rs = read('echo/src/services/media.rs');
    const body = rs.slice(rs.indexOf('pub struct NowPlaying {')).split('\n}')[0];
    const fields = [...body.matchAll(/^\s+pub (\w+):/gm)].map((m) => m[1].replace(/_(\w)/g, (_, c: string) => c.toUpperCase()));
    await update(song);
    expect(Object.keys((await getNowPlaying())!).sort()).toEqual(fields.sort());
    expect(rs).toContain(`SIGNAL_NOW_PLAYING_CHANGED: &str = "${MEDIA_SIGNALS.nowPlayingChanged}"`);
    expect(rs).toContain(`MEDIA_IFACE: &str = "${MEDIA_IFACE}"`);
  });

  it.runIf(have)('is something Bloom is allowed to read and control on a device', () => {
    const bridge = read('gecko/patches/pyxis/toolkit/actors/PyxisBridgeParent.sys.mjs');
    expect(bridge).toMatch(/getNowPlaying: "media:control",\s+command: "media:control"/);
    for (const file of ['mkosi/mkosi.sync', 'scripts/create-rootfs.sh']) {
      expect(read(file).split('"id": "org.pyxis.bloom"')[1].split('EOF')[0], file).toContain('"media:control"');
    }
  });

  it('signals each change, toggles by what is going on, and refuses what the player lacks', async () => {
    const heard: Array<string | undefined> = [];
    const off = onNowPlayingChanged((now) => heard.push(now?.status));
    await update({ ...song, can: ['play', 'pause'] });
    expect(await mediaCommand('toggle')).toBe(true);
    expect(await mediaCommand('toggle')).toBe(true);
    expect(await mediaCommand('next')).toBe(false);
    await echoClient.callMethod('media', MEDIA_IFACE, 'release', {});
    expect(heard).toEqual(['playing', 'paused', 'playing', undefined]);
    expect(await getNowPlaying()).toBeNull();
    off();
  });

  it('works the position out instead of asking for it', () => {
    const now = { ...song, updatedAt: 1000, rate: 1 } as unknown as NowPlaying;
    expect(positionAt(now, 6000)).toBe(15);
    expect(positionAt(now, 9_999_000)).toBe(200);
    expect(positionAt({ ...now, status: 'paused' }, 6000)).toBe(10);
    // A clock a little behind Echo's never runs the bar backwards.
    expect(positionAt(now, 0)).toBe(10);
  });
});
