import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useHorizontalWheel } from '../hooks/useHorizontalWheel';
import type { MouseEvent, PointerEvent } from 'react';

// The wrapper flies, but its offset stays at the destination. Browser
// scrollIntoView would instead chase the transformed preview mid-flight.
function reveal(row: HTMLElement, card: HTMLElement, center: boolean) {
  const left = card.offsetLeft;
  const right = left + card.offsetWidth;
  const margin = Math.min(44, Math.floor(row.clientWidth * 0.06));
  if (center || card.offsetWidth + 2 * margin > row.clientWidth) {
    row.scrollLeft = (left + right - row.clientWidth) / 2;
  } else if (left < row.scrollLeft + margin) {
    row.scrollLeft = card.previousElementSibling ? left - margin : 0;
  } else if (right > row.scrollLeft + row.clientWidth - margin) {
    row.scrollLeft = card.nextElementSibling ? right - row.clientWidth + margin : row.scrollWidth - row.clientWidth;
  }
}

/** Set the starting scroll before the first sibling measures its flight. */
export function positionBeforeFlight(wrapper: HTMLElement) {
  if (wrapper.previousElementSibling) return;
  const row = wrapper.closest<HTMLElement>('[data-overview-carousel]');
  if (!row || row.dataset.positioned) return;
  const selected = row.querySelector<HTMLElement>('[data-selected=true]')?.parentElement;
  if (!selected) return;
  row.dataset.positioned = 'true';
  reveal(row, selected, !!row.closest('[data-switcher]'));
}

export function useCardRow(selected: string | undefined, switcher: boolean, enabled: boolean, smooth: boolean) {
  const rowRef = useHorizontalWheel(enabled && !switcher, smooth);
  const [edges, setEdges] = useState({ before: false, after: false });
  const drag = useRef<{ id: number; x: number; start: number; moved: boolean } | null>(null);

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || !enabled || !selected) return;
    const card = row.querySelector<HTMLElement>('[data-selected=true]')?.parentElement;
    if (card) reveal(row, card, switcher);
  }, [enabled, selected, switcher, rowRef]);

  const hasCards = !!selected;
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || !enabled || !hasCards || switcher) return;
    const track = row.querySelector<HTMLElement>('[data-overview-track]')!;
    const update = () => {
      const before = row.scrollLeft > 1;
      // Transformed cards temporarily extend scrollWidth on their way in.
      // The centered track has equal gutters, even when it overflows.
      const end = track.offsetLeft * 2 + track.offsetWidth;
      const after = row.scrollLeft + row.clientWidth < end - 1;
      setEdges(old => old.before === before && old.after === after ? old : { before, after });
    };
    let width = row.clientWidth;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (row.clientWidth !== width) {
        width = row.clientWidth;
        const card = row.querySelector<HTMLElement>('[data-selected=true]')?.parentElement;
        if (card) reveal(row, card, false);
      }
      update();
    });
    observer?.observe(row);
    observer?.observe(track);
    row.addEventListener('scroll', update);
    update();
    return () => {
      observer?.disconnect();
      row.removeEventListener('scroll', update);
    };
  }, [enabled, hasCards, switcher, rowRef]);

  const page = useCallback((direction: number) => {
    const row = rowRef.current;
    if (!row) return;
    row.scrollBy({ left: direction * row.clientWidth * 0.72, behavior: smooth ? 'smooth' : 'instant' });
  }, [smooth, rowRef]);

  const finish = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== e.pointerId) return;
    delete e.currentTarget.dataset.dragging;
    if (!drag.current.moved || e.type === 'pointercancel') drag.current = null;
  };

  return {
    rowRef, edges, page,
    handlers: {
      onPointerDown(e: PointerEvent<HTMLDivElement>) {
        const row = e.currentTarget;
        drag.current = null;
        if (switcher || e.button !== 0 || e.pointerType !== 'mouse' || row.scrollWidth <= row.clientWidth ||
            (e.target as Element).closest('.px-card-close') || e.clientY >= row.getBoundingClientRect().top + row.clientHeight) return;
        drag.current = { id: e.pointerId, x: e.clientX, start: row.scrollLeft, moved: false };
      },
      onPointerMove(e: PointerEvent<HTMLDivElement>) {
        const start = drag.current;
        if (!start || start.id !== e.pointerId || !(e.buttons & 1)) return;
        const dx = start.x - e.clientX;
        if (!start.moved && Math.abs(dx) < 6) return;
        if (!start.moved) {
          start.moved = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.dataset.dragging = 'true';
        }
        e.currentTarget.scrollLeft = start.start + dx;
      },
      onPointerUp: finish,
      onPointerCancel: finish,
      onClickCapture(e: MouseEvent) {
        if (!drag.current?.moved || e.detail === 0) return;
        drag.current = null;
        e.stopPropagation();
        e.preventDefault();
      },
    },
  };
}
