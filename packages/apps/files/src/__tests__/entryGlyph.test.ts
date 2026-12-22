import { expect, it } from 'vitest';
import { entryGlyph } from '../entryGlyph';

it.each([
  ['~/Downloads', true, 'downloads'],
  ['~/Projects/Downloads', true, 'folder'],
  ['~/Photos.ipk', true, 'folder'],
  ['~/Photos.IPK', false, 'package'],
  ['~/readme.md', false, 'text'],
  ['~/sample.unknown', false, 'file'],
] as const)('chooses the %s symbol by location and type', (path, isDirectory, glyph) => {
  const name = path.slice(path.lastIndexOf('/') + 1);
  expect(entryGlyph({ name, path, isDirectory, isFile: !isDirectory, isSymlink: false, size: 0 })).toBe(glyph);
});
