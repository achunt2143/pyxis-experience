import { describe, expect, it } from 'vitest';
import type { InstallPhase, InstallProgress, PackageInfo } from '@pyxis/app-sdk';
import {
  actionWord, compareVersions, formatSize, isInstallingPhase, listSections, makerOf, percentOf,
  rowCaption, rowState, sequenceNumber, stepRows, summary, upgradeKindOf,
} from '../model';

const pkg = (over: Partial<PackageInfo>): PackageInfo =>
  ({ path: '/home/a.ipk', package: 'a', version: '1.0.0', architecture: 'all', description: '', maintainer: '',
    installedSize: 0, title: null, vendor: null, appType: null, requiredPermissions: [], installed: false,
    installedVersion: null, ...over }) as PackageInfo;
const at = (phase: InstallPhase): InstallProgress => ({ phase, message: '', package: 'a' });
const had = { installed: true, installedVersion: '1.0.0' };

describe('installer model', () => {
  it('formats sizes', () => {
    expect(formatSize(0)).toBe('—');
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(2048)).toBe('2.0 KB');
    expect(formatSize(3 * 1024 * 1024)).toBe('3.0 MB');
  });

  it('compares versions and says what installing would do', () => {
    expect(compareVersions('1.2.0', '1.10.0')).toBe(-1);
    expect(compareVersions('2.0', '2.0.0')).toBe(0);
    expect(upgradeKindOf(null)).toBeNull();
    const cases: [Partial<PackageInfo>, string, string][] = [
      [{}, 'Install', ''],
      [{ ...had, version: '1.1.0' }, 'Update', 'Update 1.1.0'],
      [{ ...had, version: '0.9.0' }, 'Install older', 'Older 0.9.0'],
      [had, 'Reinstall', ''],
    ];
    for (const [over, action, state] of cases) {
      expect(actionWord(pkg(over))).toBe(action);
      expect(rowState(pkg(over))).toBe(state);
    }
  });

  it('splits the list in two, and searches both by name, maker and description', () => {
    const list = [pkg({ title: 'Weather', vendor: 'Example' }), pkg({ package: 'b', ...had, description: 'Note-taking' }), pkg({ package: 'c', installedVersion: '1' })];
    const names = (q: string) => Object.values(listSections(list, q)).map((ps) => ps.map((p) => p.package));
    expect(names('')).toEqual([['a'], ['b', 'c']]);
    expect(names(' EXAMPLE ')).toEqual([['a'], []]);
    expect(names('note')).toEqual([[], ['b']]);
    expect(summary(list)).toBe('3 packages · 2 installed');
    expect(summary(list.slice(0, 1))).toBe('1 package');
  });

  it('captions a row with the version that is there now, and never an email address', () => {
    expect(makerOf(pkg({ maintainer: 'Pyxis Project <dev@pyxis.local>' }))).toBe('Pyxis Project');
    expect(rowCaption(pkg({ ...had, version: '2.0.0', vendor: 'Example' }))).toBe('1.0.0 · Example');
    expect(sequenceNumber(0)).toBe('01');
  });

  it('places each step, and blames the furthest one seen for a failure', () => {
    const states = (phase: InstallPhase, ...seen: InstallPhase[]) => stepRows(at(phase), new Map(seen.map((p) => [p, p]))).map((r) => r.state);
    expect(states('idle')).toEqual(['waiting', 'waiting', 'waiting']);
    expect(states('verifying')).toEqual(['running', 'waiting', 'waiting']);
    expect(states('installing', 'verifying')).toEqual(['done', 'running', 'waiting']);
    expect(states('failed', 'verifying', 'installing')).toEqual(['done', 'failed', 'waiting']);
    expect(states('failed')).toEqual(['failed', 'waiting', 'waiting']);
    expect(states('done')).toEqual(['done', 'done', 'done']);
    expect(percentOf(stepRows(at('idle'), new Map()))).toBe(0);
    expect(percentOf(stepRows(at('verifying'), new Map()))).toBe(17);
    expect(percentOf(stepRows(at('done'), new Map()))).toBe(100);
    expect(isInstallingPhase('registering')).toBe(true);
    expect(isInstallingPhase('failed')).toBe(false);
  });
});
