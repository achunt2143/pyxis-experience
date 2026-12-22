/** Solid icon backgrounds. Full-strength manifest hues are reserved for light and motion. */
export const TILE_FILLS = {
  terminal: '#202c39',
  browser: '#336f9b',
  files: '#b46b32',
  notes: '#aa811f',
  contacts: '#327e79',
  tasks: '#6459af',
  settings: '#536476',
  installer: '#b55933',
  setup: '#5b56b1',
} as const;

// Small white letters need more contrast than an app glyph. Keep the same
// colour for a name in a directory, detail pane, bookmark or search result.
export const MONOGRAM_FILLS = [
  TILE_FILLS.browser, '#306f67', '#6b578c', '#955831',
  '#466579', '#955157', '#526b4c', '#805f35',
] as const;

export function monogramFill(label: string): string {
  const key = label.trim().normalize().toLowerCase();
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (Math.imul(31, hash) + key.charCodeAt(i)) | 0;
  return MONOGRAM_FILLS[((hash ^ (hash >>> 16)) >>> 0) % MONOGRAM_FILLS.length];
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = Array.from(parts[0]);
  const last = Array.from(parts[parts.length - 1]);
  return (parts.length === 1 ? first.slice(0, 2).join('') : first[0] + last[0]).toUpperCase();
}
