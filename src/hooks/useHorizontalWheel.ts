import { useLayoutEffect, useRef } from 'react';

/** Let an ordinary mouse browse a single horizontal row. React's delegated
 * wheel handler is passive, so consume only the vertical gestures we use. */
export function useHorizontalWheel(enabled: boolean, smoothSteps = false) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = ref.current;
    if (!enabled || !row) return;
    let frame = 0;
    let target = 0;
    const stop = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    // Keep native horizontal trackpad scrolling and browser zoom intact.
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) {
        stop();
        return;
      }
      if (row.scrollWidth <= row.clientWidth) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? row.clientWidth : 1;
      const delta = event.deltaY * unit;
      // Pixel deltas already carry trackpad momentum. Only ease discrete
      // wheel steps, and drop queued distance immediately on reversal.
      if (!smoothSteps || event.deltaMode === 0) {
        stop();
        row.scrollLeft += delta;
        return;
      }
      const start = row.scrollLeft;
      const from = frame && (target - start) * delta > 0 ? target : start;
      stop();
      target = Math.min(row.scrollWidth - row.clientWidth, Math.max(0, from + delta));
      const began = performance.now();
      const glide = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - began) / 120));
        row.scrollLeft = start + (target - start) * (1 - (1 - t) ** 3);
        frame = t < 1 ? requestAnimationFrame(glide) : 0;
      };
      frame = requestAnimationFrame(glide);
    };
    row.addEventListener('wheel', wheel, { passive: false });
    row.addEventListener('pointerdown', stop, true);
    window.addEventListener('keydown', stop, true);
    return () => {
      stop();
      row.removeEventListener('wheel', wheel);
      row.removeEventListener('pointerdown', stop, true);
      window.removeEventListener('keydown', stop, true);
    };
  }, [enabled, smoothSteps]);
  return ref;
}
