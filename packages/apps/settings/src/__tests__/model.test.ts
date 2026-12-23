// What the rail says under each section, and what it offers beside it.
import { describe, expect, it } from 'vitest';
import type { NetworkStatus, SessionState, VolumeState } from '@pyxis/app-sdk';
import { railCaption, SECTIONS, waitingOn, type RailState } from '../model';

const caption = (id: string, state: RailState) => railCaption(SECTIONS.find((s) => s.id === id)!, state);
const session = (has_password: boolean) => ({ user: 'andrew', display_name: 'Andrew', has_password }) as SessionState;
const offline = { connected: false } as NetworkStatus;

describe('railCaption', () => {
  it('says what a section holds until its state is known', () => {
    for (const s of SECTIONS) expect(railCaption(s, {})).toBe(s.caption);
  });

  it('says how the section stands now', () => {
    expect(caption('appearance', { theme: 'dark', wallpaper: 'aurora' })).toBe('Dark · Aurora');
    expect(caption('sound', { volume: { volume: 40, muted: false } as VolumeState, output: 'Speakers' })).toBe('40% · Speakers');
    expect(caption('sound', { volume: { volume: 40, muted: true } as VolumeState })).toBe('Muted');
    expect(caption('network', { network: offline })).toBe('Not connected');
    expect(caption('users', { session: session(true), lockAfter: null })).toBe('Andrew · never locks');
  });
});

describe('waitingOn', () => {
  it('offers nothing when nothing waits', () => {
    expect(waitingOn({}, 'appearance')).toBeNull();
    expect(waitingOn({ session: session(true), access: 0 }, 'appearance')).toBeNull();
  });

  it('puts open system access first, then the network, then a missing password', () => {
    const all = { access: 1, network: offline, session: session(false) };
    expect(waitingOn(all, 'appearance')).toMatchObject({ section: 'system', drill: 'access' });
    expect(waitingOn({ ...all, access: 0 }, 'appearance')).toMatchObject({ section: 'network' });
    expect(waitingOn({ session: session(false) }, 'appearance')).toMatchObject({ section: 'users', drill: 'password' });
  });

  it('skips what is already in the open section', () => {
    expect(waitingOn({ access: 1, network: offline }, 'system')).toMatchObject({ section: 'network' });
    expect(waitingOn({ session: session(false) }, 'users')).toBeNull();
  });
});
