/**
 * Setup's pure parts: which pages each mode walks, what each page needs
 * before Next, and how disks and zones read. No Duyo here, so it is unit
 * testable and shared by every view.
 */
import { USER_NAME_PATTERN, type SetupDisk, type SetupMode, type SetupStep, t } from '@pyxis/app-sdk';

export type PageId =
  | 'welcome'
  | 'language'
  | 'keyboard'
  | 'disk'
  | 'encryption'
  | 'account'
  | 'timezone'
  | 'summary'
  | 'progress'
  | 'done';

/** The pages the user walks before the work starts, per mode (§5.4). */
export function pagesFor(mode: 'live' | 'first-boot'): PageId[] {
  return mode === 'live'
    ? ['welcome', 'language', 'keyboard', 'disk', 'encryption', 'account', 'timezone', 'summary']
    : ['welcome', 'language', 'keyboard', 'account', 'timezone', 'summary'];
}

export const PAGE_TITLES: Record<PageId, string> = {
  welcome: 'Welcome',
  language: 'Language',
  keyboard: 'Keyboard',
  disk: 'Disk',
  encryption: 'Encryption',
  account: 'Account',
  timezone: t('Time zone'),
  summary: 'Summary',
  progress: 'Installing',
  done: 'Done',
};

export function windowTitle(mode: SetupMode | null): string {
  return mode === 'first-boot' ? t('Welcome to Pyxis') : t('Install Pyxis');
}

export interface Form {
  language: string;
  keyboard: string;
  diskId: string;
  encrypt: boolean;
  passphrase: string;
  passphrase2: string;
  fullName: string;
  userName: string;
  /** The user typed in the user name field, so it no longer follows the full name. */
  userNameEdited: boolean;
  password: string;
  password2: string;
  timezone: string;
  /** What the user typed to confirm erasing the disk. */
  confirm: string;
}

export const emptyForm = (): Form => ({
  language: '',
  keyboard: '',
  diskId: '',
  encrypt: false,
  passphrase: '',
  passphrase2: '',
  fullName: '',
  userName: '',
  userNameEdited: false,
  password: '',
  password2: '',
  timezone: '',
  confirm: '',
});

export const MIN_PASSPHRASE = 8;

/** Why the encryption choice can't proceed, or null. Off is always fine. */
export function encryptionProblem(f: Form): string | null {
  if (!f.encrypt) return null;
  if (f.passphrase.length < MIN_PASSPHRASE) return t('Use at least {count} characters.', { count: MIN_PASSPHRASE });
  if (f.passphrase !== f.passphrase2) return t('The two passphrases are not the same.');
  return null;
}

/** Why the user name is not valid, or null. */
export function userNameProblem(name: string): string | null {
  if (name === '') return t('Choose a username.');
  if (!USER_NAME_PATTERN.test(name)) {
    return t('Use lower-case letters, digits, "-" and "_", starting with a letter, at most 32 characters.');
  }
  if (['root', 'daemon', 'geckouser', 'pyxisapp', 'nobody'].includes(name)) return `"${name}" is already used by the system.`;
  return null;
}

/** Why the account can't proceed, or null. */
export function accountProblem(f: Form): string | null {
  if (f.fullName.trim() === '') return t('Enter your name.');
  const name = userNameProblem(f.userName);
  if (name) return name;
  if (f.password === '') return t('Choose a password.');
  if (f.password !== f.password2) return t('The two passwords are not the same.');
  return null;
}

/** The disk can be installed to: not the medium Pyxis runs from, and big enough. */
export function diskUsable(d: SetupDisk | undefined): d is SetupDisk {
  return d !== undefined && !d.bootMedium && !d.tooSmall;
}

/** Why a disk can't be chosen, in words; null when it can. */
export function diskWhyNot(d: SetupDisk): string | null {
  if (d.bootMedium) return t('Pyxis is running from this disk.');
  if (d.tooSmall) return t('Too small: Pyxis needs at least 16 GB.');
  return null;
}

/** "64 GB" / "512 GB" / "1.0 TB", decimal units like the label on the box. */
export function formatSize(bytes: number): string {
  if (bytes >= 1e12) return `${(bytes / 1e12).toFixed(1)} TB`;
  return `${Math.round(bytes / 1e9)} GB`;
}

/** "Samsung · Samsung SSD 970 EVO" without repeating the vendor when the model already starts with it. */
export function diskName(d: SetupDisk): string {
  const vendor = d.vendor.trim();
  const model = d.model.trim();
  if (vendor === '' || model.toLowerCase().startsWith(vendor.toLowerCase())) return model || vendor || t('Unknown disk');
  return `${vendor} ${model}`;
}

export function diskDetail(d: SetupDisk, disks: SetupDisk[] = []): string {
  const parts = [formatSize(d.sizeBytes), d.transport !== '' ? d.transport.toUpperCase() : '', d.removable ? 'removable' : ''];
  if (disks.some(other => other.id !== d.id && diskName(other) === diskName(d))) {
    parts.push(`ID ${d.id}`);
  }
  return parts.filter(Boolean).join(' · ');
}

/** "Europe/London" -> "London", "America/Argentina/Buenos_Aires" -> "Buenos Aires". */
export function zoneCity(id: string): string {
  return (id.split('/').pop() ?? id).replace(/_/g, ' ');
}

export function zoneRegion(id: string): string {
  const parts = id.split('/');
  return parts.length > 1 ? parts.slice(0, -1).join(' / ').replace(/_/g, ' ') : '';
}

/** Zones matching `query` (case-insensitive, any word of it in the id), at most `limit`. */
export function filterZones(ids: readonly string[], query: string, limit = 80): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = words.length === 0 ? ids : ids.filter((id) => {
    const hay = id.toLowerCase().replace(/_/g, ' ');
    return words.every((w) => hay.includes(w));
  });
  return hits.slice(0, limit);
}

/** Whether Next may be pressed on `page`. */
export function canAdvance(page: PageId, f: Form, disks: readonly SetupDisk[]): boolean {
  switch (page) {
    case 'welcome':
      return true;
    case 'language':
      return f.language !== '';
    case 'keyboard':
      return f.keyboard !== '';
    case 'disk':
      return diskUsable(disks.find((d) => d.id === f.diskId));
    case 'encryption':
      return encryptionProblem(f) === null;
    case 'account':
      return accountProblem(f) === null;
    case 'timezone':
      return f.timezone !== '';
    default:
      return false;
  }
}

/** Install is enabled only once the typed text is exactly the disk's model. */
export function confirmMatches(typed: string, disk: SetupDisk | undefined): boolean {
  return disk !== undefined && disk.model !== '' && typed === disk.model;
}

export const STEP_LABELS: Record<SetupStep, string> = {
  checking: t('Checking the install medium'),
  partitioning: t('Preparing the disk'),
  encrypting: t('Setting up encryption'),
  writing: t('Copying Pyxis to the disk'),
  bootloader: t('Installing the boot loader'),
  account: t('Creating your account'),
  finishing: t('Finishing up'),
};

/** The steps a given install will walk (encrypting only when asked). */
export function stepsFor(encrypt: boolean, all: readonly SetupStep[]): SetupStep[] {
  return all.filter((s) => encrypt || s !== 'encrypting');
}
