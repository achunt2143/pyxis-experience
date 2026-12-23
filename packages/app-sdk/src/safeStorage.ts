/**
 * localStorage for the dev server's stand-ins, and never on a device.
 *
 * An app may use localStorage on `pyxis://` (alpha 8), but its first read waits
 * for the disk with the page frozen: 10 ms on a quiet one, seconds on a busy
 * one. Everything Pyxis keeps goes through Echo, so on a device these answer
 * "nothing saved" at once. They also answer that wherever a browser refuses
 * storage.
 */
const onDevice = (): boolean => window.location.protocol === 'pyxis:';

export function safeGetItem(key: string): string | null {
  if (onDevice()) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSetItem(key: string, value: string): void {
  if (onDevice()) return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* see the header */
  }
}
