// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { playSystemSound } from '@pyxis/app-sdk';
import { batteryCue, useLockSounds } from '../useShellSounds';

vi.mock('@pyxis/app-sdk', () => ({ playSystemSound: vi.fn() }));

afterEach(() => vi.clearAllMocks());

it('only plays battery alerts on transitions and prioritizes the lower threshold', () => {
  const b = (level: number, charging = false) => ({ present: true, level, charging });
  expect(batteryCue(null, b(1))).toBeUndefined();
  expect(batteryCue(b(30), b(20))).toBe('low-battery');
  expect(batteryCue(b(20), b(19))).toBeUndefined();
  expect(batteryCue(b(30), b(4))).toBe('very-low-battery');
  expect(batteryCue(b(4), b(5, true))).toBe('battery-charging');
  expect(batteryCue(b(99, true), b(100, true))).toBe('battery-done');
  expect(batteryCue(b(100, true), b(100))).toBe('battery-not-charging');
  // It stops charging at its limit, with the cable still in.
  expect(batteryCue(b(85, true), { ...b(86), plugged: true })).toBeUndefined();
  expect(batteryCue({ ...b(86), plugged: true }, b(86))).toBe('battery-not-charging');
});

it('answers a lock and an unlock, and stays quiet on the first session sample', () => {
  const { rerender } = renderHook(({ locked }) => useLockSounds(locked), {
    initialProps: { locked: undefined as boolean | undefined },
  });
  rerender({ locked: false });
  expect(playSystemSound).not.toHaveBeenCalled();
  rerender({ locked: true });
  rerender({ locked: true });
  rerender({ locked: false });
  expect(vi.mocked(playSystemSound).mock.calls).toEqual([['screen-lock'], ['screen-unlock']]);
});
