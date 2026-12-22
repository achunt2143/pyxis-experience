import type { Component } from '@duyojs/duyo';

/**
 * Prepare a single empty inspector between interactions. The app still
 * creates it on demand if input arrives first or idle callbacks are absent.
 * Schedule again after removing a populated inspector on exit.
 */
export function idlePanelPreparation(owner: Component, prepare: () => void): () => void {
  let pending: number | undefined;
  owner.onDestroy(() => {
    if (pending !== undefined) window.cancelIdleCallback(pending);
  });
  return () => {
    if (owner.destroyed || pending !== undefined || typeof window.requestIdleCallback !== 'function') return;
    pending = window.requestIdleCallback(() => {
      pending = undefined;
      if (!owner.destroyed) prepare();
    });
  };
}

/**
 * Selection changes immediately. Keep the old inspector in its inactive slot
 * just long enough to finish the stack's return. Reopening reuses that slot.
 * Read the actual animations after React commits, including Reduced or Off.
 */
export function afterPanelExit(panel: Component, remove: () => void) {
  const shell = document.querySelector(`[data-duyo-id="${panel.id}"]`)?.closest('.repanel__panel');
  if (!shell?.getAnimations) {
    remove();
    return;
  }
  requestAnimationFrame(() => {
    if (panel.destroyed || shell.hasAttribute('data-active')) return;
    const animations = shell.getAnimations();
    void Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      if (!panel.destroyed && !shell.hasAttribute('data-active')) remove();
    });
  });
}
