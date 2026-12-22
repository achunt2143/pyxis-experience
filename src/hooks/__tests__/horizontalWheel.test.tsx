// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useHorizontalWheel } from '../useHorizontalWheel';

function Row({ smooth }: { smooth: boolean }) {
  return <div ref={useHorizontalWheel(true, smooth)} />;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('accumulates wheel steps, reverses from the visible position and yields to direct input', () => {
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    frames.set(++id, fn);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (n: number) => frames.delete(n));
  vi.spyOn(performance, 'now').mockReturnValue(0);
  function tick(ms: number) {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach(fn => fn(ms));
  }
  const { container, rerender } = render(<Row smooth />);
  const row = container.firstElementChild as HTMLElement;
  Object.defineProperties(row, { clientWidth: { value: 300 }, scrollWidth: { value: 700 } });
  const step = (deltaY: number) => fireEvent.wheel(row, { deltaY, deltaMode: 1 });
  step(2);
  step(1);
  tick(60);
  expect(row.scrollLeft).toBeGreaterThan(64);
  expect(row.scrollLeft).toBeLessThan(96);
  const current = row.scrollLeft;
  step(-1);
  tick(120);
  expect(row.scrollLeft).toBe(current - 32);
  step(3);
  fireEvent.wheel(row, { deltaY: 4, deltaMode: 0 });
  tick(160);
  expect(row.scrollLeft).toBe(current - 28);
  step(1);
  fireEvent.pointerDown(row);
  expect(frames.size).toBe(0);
  rerender(<Row smooth={false} />);
  step(1);
  expect(row.scrollLeft).toBe(current + 4);
  expect(frames.size).toBe(0);
});
