/**
 * A stand-in for echo's setup service (echo/src/services/setup.rs) for the dev
 * server and tests, so the Setup app can be walked through without a device.
 * Reply shapes follow §5.2 of docs/internal/pyxis-install-update-recovery-plan.md
 * (geckos repo); setupContract.test.ts checks the names against the Rust file.
 *
 * Mode: `?setup=live|first-boot|installed` in the page's URL (remembered in
 * `localStorage['pyxis.mock.setup']`, so Bloom and the app, two pages in dev,
 * agree), else the stored value, else `installed`.
 *
 * Disks: a 64 GB SSD, the USB stick the medium is on (`bootMedium`), and an
 * 8 GB card (too small). `install` checks what the real one checks (mode,
 * confirmation equals the model, not the boot medium, not too small, a valid
 * user name, a password) and then walks every step over ~6 s by signals.
 */
import { safeGetItem, safeSetItem } from './safeStorage';

export const MOCK_SETUP_MODE_KEY = 'pyxis.mock.setup';
/** Total length of the fake install, ms. */
export const MOCK_SETUP_INSTALL_MS = 6000;
const GIB = 1024 ** 3;
const IFACE = 'org.pyxis.setup';
type FanOut = (signal: string, data: unknown, ifaceOverride?: string) => void;
type Mode = 'live' | 'first-boot' | 'installed';

let override: Mode | null = null;
let installing = false;
let timers: ReturnType<typeof setTimeout>[] = [];

function fromUrl(): Mode | null {
  try {
    const v = new URLSearchParams(globalThis.location?.search ?? '').get('setup');
    if (v === 'live' || v === 'first-boot' || v === 'installed') {
      safeSetItem(MOCK_SETUP_MODE_KEY, v);
      return v;
    }
  } catch {
    /* no location */
  }
  return null;
}

export function mockSetupMode(): Mode {
  if (override) return override;
  const url = fromUrl();
  if (url) return url;
  const stored = safeGetItem(MOCK_SETUP_MODE_KEY);
  return stored === 'live' || stored === 'first-boot' ? stored : 'installed';
}

/** Tests: force a mode (null: back to URL/storage) and stop anything in flight. */
export function resetMockSetup(mode: Mode | null = null): void {
  timers.forEach(clearTimeout);
  timers = [];
  installing = false;
  override = mode;
}

const DISKS = [
  { id: '3f9a1c07b2d4e611', model: 'Samsung SSD 970 EVO', vendor: 'Samsung', sizeBytes: 64 * GIB, removable: false, bootMedium: false, transport: 'nvme', tooSmall: false },
  { id: '9c02ae5571d3b8f0', model: 'Ultra Fit', vendor: 'SanDisk', sizeBytes: 32 * GIB, removable: true, bootMedium: true, transport: 'usb', tooSmall: false },
  { id: '51d7e0c9a3b6f284', model: 'SD Card Reader', vendor: 'Generic', sizeBytes: 8 * GIB, removable: true, bootMedium: false, transport: 'usb', tooSmall: true },
];

const KEYBOARDS = [
  { id: 'us', name: 'English (US)' },
  { id: 'gb', name: 'English (UK)' },
  { id: 'de', name: 'German' },
  { id: 'fr', name: 'French' },
  { id: 'es', name: 'Spanish' },
  { id: 'se', name: 'Swedish' },
];

const LANGUAGES = [
  { id: 'en_US.UTF-8', name: 'English (US)' },
  { id: 'en_GB.UTF-8', name: 'English (UK)' },
];

const STEPS = ['checking', 'partitioning', 'encrypting', 'writing', 'bootloader', 'account', 'finishing'] as const;

function validAccount(a: unknown): string | null {
  const acc = a as { name?: unknown; password?: unknown } | null | undefined;
  if (typeof acc?.name !== 'string' || !/^[a-z_][a-z0-9_-]{0,31}$/.test(acc.name)) return 'that user name is not valid';
  if (['root', 'daemon', 'geckouser', 'pyxisapp'].includes(acc.name)) return `the name '${acc.name}' is taken`;
  if (typeof acc.password !== 'string' || acc.password === '') return 'the password is empty';
  return null;
}

function walk(withEncryption: boolean, fanOut?: FanOut): void {
  const steps = STEPS.filter((s) => withEncryption || s !== 'encrypting');
  const each = MOCK_SETUP_INSTALL_MS / steps.length;
  const ticks = 3;
  steps.forEach((step, i) => {
    for (let t = 0; t < ticks; t++) {
      timers.push(
        setTimeout(() => {
          fanOut?.('SetupProgress', { step, progress: (i + (t + 1) / ticks) / steps.length }, IFACE);
        }, each * i + (each * t) / ticks)
      );
    }
  });
  timers.push(
    setTimeout(() => {
      installing = false;
      fanOut?.('SetupFinished', { ok: true, error: '' }, IFACE);
    }, MOCK_SETUP_INSTALL_MS)
  );
}

export function mockSetup(method: string, args: Record<string, unknown>, fanOut?: FanOut): unknown {
  const mode = mockSetupMode();
  switch (method) {
    case 'getMode':
      return { mode, version: '0.7.1-alpha7' };
    case 'listDisks':
      return { disks: DISKS.map((d) => ({ ...d })) };
    case 'listKeyboards':
      return { layouts: KEYBOARDS.map((k) => ({ ...k })) };
    case 'listLanguages':
      return { languages: LANGUAGES.map((l) => ({ ...l })) };
    case 'install': {
      if (mode !== 'live') return { ok: false, error: 'installing is only possible from the live medium' };
      if (installing) return { ok: false, error: 'an install is already running' };
      const disk = DISKS.find((d) => d.id === args.diskId);
      if (!disk) return { ok: false, error: 'that disk is not there any more' };
      if (disk.bootMedium) return { ok: false, error: 'that disk is the one Pyxis is running from' };
      if (disk.tooSmall) return { ok: false, error: 'that disk is smaller than 16 GB' };
      if (args.confirm !== disk.model) return { ok: false, error: 'the typed name does not match the disk' };
      const bad = validAccount(args.account);
      if (bad) return { ok: false, error: bad };
      installing = true;
      const enc = args.encryption as { passphrase?: unknown } | null | undefined;
      walk(Boolean(enc && typeof enc.passphrase === 'string' && enc.passphrase !== ''), fanOut);
      return { ok: true, started: true };
    }
    case 'createAccount': {
      if (mode !== 'first-boot') return { ok: false, error: 'an account can only be made at first boot' };
      const bad = validAccount(args.account);
      if (bad) return { ok: false, error: bad };
      return { ok: true, reboot: true };
    }
    default:
      return { ok: false, error: `mock setup service has no '${method}'` };
  }
}
