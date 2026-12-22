import { describe, expect, it } from 'vitest';
import type { SetupDisk } from '@pyxis/app-sdk';
import {
  accountProblem,
  canAdvance,
  confirmMatches,
  diskDetail,
  diskName,
  diskUsable,
  emptyForm,
  encryptionProblem,
  filterZones,
  formatSize,
  pagesFor,
  stepsFor,
  userNameProblem,
  windowTitle,
  zoneCity,
  zoneRegion,
} from '../model';

const disk = (over: Partial<SetupDisk> = {}): SetupDisk => ({
  id: 'a', model: 'Samsung SSD 970 EVO', vendor: 'Samsung', sizeBytes: 500e9, removable: false,
  bootMedium: false, transport: 'nvme', tooSmall: false, ...over,
});

describe('the walk', () => {
  it('live has a disk and encryption, first boot has neither', () => {
    expect(pagesFor('live')).toEqual(['welcome', 'language', 'keyboard', 'disk', 'encryption', 'account', 'timezone', 'summary']);
    expect(pagesFor('first-boot')).toEqual(['welcome', 'language', 'keyboard', 'account', 'timezone', 'summary']);
  });
  it('titles the window by mode', () => {
    expect(windowTitle('live')).toBe('Install Pyxis');
    expect(windowTitle('first-boot')).toBe('Welcome to Pyxis');
  });
  it('the encrypting step is skipped unless asked for', () => {
    const all = ['checking', 'encrypting', 'writing'] as const;
    expect(stepsFor(false, all)).toEqual(['checking', 'writing']);
    expect(stepsFor(true, all)).toEqual(['checking', 'encrypting', 'writing']);
  });
});

describe('disks', () => {
  it('the boot medium and a too-small disk are not usable', () => {
    expect(diskUsable(disk())).toBe(true);
    expect(diskUsable(disk({ bootMedium: true }))).toBe(false);
    expect(diskUsable(disk({ tooSmall: true }))).toBe(false);
    expect(diskUsable(undefined)).toBe(false);
  });
  it('names a disk without repeating its vendor', () => {
    expect(diskName(disk())).toBe('Samsung SSD 970 EVO');
    expect(diskName(disk({ model: 'Ultra Fit', vendor: 'SanDisk' }))).toBe('SanDisk Ultra Fit');
    expect(formatSize(512_110_190_592)).toBe('512 GB');
    expect(formatSize(2e12)).toBe('2.0 TB');
    const twin = disk({ id: 'b' });
    expect(diskDetail(twin, [disk({ id: 'a' }), twin])).toContain('ID b');
    expect(diskDetail(disk({ removable: true, transport: 'usb' }))).toBe('500 GB · USB · removable');
  });
  it('Install needs the model typed exactly', () => {
    const d = disk();
    expect(confirmMatches('Samsung SSD 970 EVO', d)).toBe(true);
    expect(confirmMatches('samsung ssd 970 evo', d)).toBe(false);
    expect(confirmMatches('Samsung SSD 970 EVO ', d)).toBe(false);
    expect(confirmMatches('', d)).toBe(false);
    expect(confirmMatches('x', undefined)).toBe(false);
    expect(confirmMatches('', disk({ model: '' }))).toBe(false);
  });
});

describe('what each page needs', () => {
  const ready = () => ({
    ...emptyForm(), language: 'en_US.UTF-8', keyboard: 'us', diskId: 'a', fullName: 'Ada Lovelace',
    userName: 'ada', password: 'pw', password2: 'pw', timezone: 'Europe/London',
  });
  it('gates Next page by page', () => {
    const disks = [disk()];
    const f = ready();
    for (const page of ['welcome', 'language', 'keyboard', 'disk', 'encryption', 'account', 'timezone'] as const) {
      expect(canAdvance(page, f, disks), page).toBe(true);
    }
    expect(canAdvance('language', { ...f, language: '' }, disks)).toBe(false);
    expect(canAdvance('disk', { ...f, diskId: '' }, disks)).toBe(false);
    expect(canAdvance('disk', f, [disk({ bootMedium: true })])).toBe(false);
    expect(canAdvance('timezone', { ...f, timezone: '' }, disks)).toBe(false);
    expect(canAdvance('summary', f, disks)).toBe(false); // the Summary has its own button
  });
  it('encryption is optional, but a passphrase must be long enough and typed twice', () => {
    expect(encryptionProblem(emptyForm())).toBeNull();
    const on = { ...emptyForm(), encrypt: true };
    expect(encryptionProblem(on)).toMatch(/at least 8/);
    expect(encryptionProblem({ ...on, passphrase: 'longenough', passphrase2: 'different1' })).toMatch(/not the same/);
    expect(encryptionProblem({ ...on, passphrase: 'longenough', passphrase2: 'longenough' })).toBeNull();
  });
  it('accounts need a name, a valid user name and a matching password', () => {
    expect(accountProblem(ready())).toBeNull();
    expect(accountProblem({ ...ready(), fullName: ' ' })).toMatch(/name/);
    expect(accountProblem({ ...ready(), password: '', password2: '' })).toMatch(/password/);
    expect(accountProblem({ ...ready(), password2: 'other' })).toMatch(/not the same/);
    expect(userNameProblem('Ada')).not.toBeNull();
    expect(userNameProblem('1ada')).not.toBeNull();
    expect(userNameProblem('a'.repeat(33))).not.toBeNull();
    expect(userNameProblem('root')).toMatch(/system/);
    expect(userNameProblem('ada_l-2')).toBeNull();
  });
});

describe('zones', () => {
  it('reads a zone id as a city and a region', () => {
    expect(zoneCity('America/Argentina/Buenos_Aires')).toBe('Buenos Aires');
    expect(zoneRegion('America/Argentina/Buenos_Aires')).toBe('America / Argentina');
    expect(zoneCity('UTC')).toBe('UTC');
  });
  it('searches every word, ignoring case and underscores', () => {
    const ids = ['Europe/London', 'America/New_York', 'America/Argentina/Buenos_Aires', 'Asia/Tokyo'];
    expect(filterZones(ids, 'new york')).toEqual(['America/New_York']);
    expect(filterZones(ids, 'AMERICA')).toEqual(['America/New_York', 'America/Argentina/Buenos_Aires']);
    expect(filterZones(ids, '')).toEqual(ids);
    expect(filterZones(ids, 'nowhere')).toEqual([]);
    expect(filterZones(ids, '', 2)).toHaveLength(2);
  });
});
