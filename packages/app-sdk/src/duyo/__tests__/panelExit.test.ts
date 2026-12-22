import { afterEach, expect, it, vi } from 'vitest';
import type { Component } from '@duyojs/duyo';
import { afterPanelExit } from '../panelExit';

function inspector() {
  vi.useFakeTimers();
  const shell = document.createElement('div');
  shell.className = 'repanel__panel';
  shell.innerHTML = '<div data-duyo-id="details"></div>';
  document.body.appendChild(shell);
  let resolve!: () => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<void>((done, cancel) => {
    resolve = done;
    reject = cancel;
  });
  Object.defineProperty(shell, 'getAnimations', { value: () => [{ finished: promise }] });
  const remove = vi.fn();
  afterPanelExit({ id: 'details' } as Component, remove);
  return { shell, resolve, reject, remove };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

it('removes a closed inspector only after its actual return finishes', async () => {
  const { resolve, remove } = inspector();
  await vi.advanceTimersByTimeAsync(500);
  expect(remove).not.toHaveBeenCalled();
  resolve();
  await vi.advanceTimersByTimeAsync(0);
  expect(remove).toHaveBeenCalledTimes(1);
});

it('keeps the inspector if it reopens during the return', async () => {
  const { shell, reject, remove } = inspector();
  await vi.advanceTimersByTimeAsync(30);
  shell.setAttribute('data-active', 'true');
  reject(new Error('Transition interrupted'));
  await vi.advanceTimersByTimeAsync(0);
  expect(remove).not.toHaveBeenCalled();
});
