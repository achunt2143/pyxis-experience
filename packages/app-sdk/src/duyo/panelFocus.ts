import type { Component } from '@duyojs/duyo';

/**
 * A shortcut can bring a panel forward and focus its field in the same event.
 * React may still have the old panel active, with the field inert or unmounted.
 * Try immediately for a visible panel, otherwise re-query after that commit.
 */
export function focusPanelInput(field: Component, select = false) {
  const focus = () => {
    if (field.destroyed) return true;
    const host = `[data-duyo-id="${field.id}"]`;
    const input = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`input${host}, ${host} input, ${host} textarea`);
    if (!input || input.closest('[inert]')) return false;
    input.focus();
    if (select) input.select();
    return true;
  };
  if (!focus()) requestAnimationFrame(focus);
}
