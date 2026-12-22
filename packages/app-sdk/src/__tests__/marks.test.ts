import { describe, expect, it } from 'vitest';
import { initials, MONOGRAM_FILLS, monogramFill } from '../marks';

describe('monograms', () => {
  it('keeps the same ink between lists, search and detail, including normalized names', () => {
    expect(monogramFill('  Renée Duval ')).toBe(monogramFill('RENE\u0301E DUVAL'));
    expect(initials('  Renée Duval ')).toBe('RD');
    expect(initials('Al')).toBe('AL');
    expect(initials(' ')).toBe('?');
  });

  it('gives white initials at least 4.5:1 contrast on every background', () => {
    for (const color of MONOGRAM_FILLS) {
      const [r, g, b] = [1, 3, 5].map(start => {
        const c = parseInt(color.slice(start, start + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      expect(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05), color).toBeGreaterThanOrEqual(4.5);
    }
  });
});
