import { afterEach, beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  document.head.innerHTML = '<meta name="application-name" content="Notes">';
  document.title = '';
});
afterEach(() => { document.head.innerHTML = ''; });

it('keeps the name until the view is drawn, then follows what is open', async () => {
  const { nameWindow, publishWindowName } = await import('../windowName');
  nameWindow('Groceries');
  expect(document.title, 'an early title would tell Evo the view is up').toBe('');
  publishWindowName();
  expect(document.title).toBe('Groceries');
  nameWindow('  Alpha 8 \n list ');
  expect(document.title).toBe('Alpha 8 list');
  nameWindow(null);
  expect(document.title).toBe('Notes');
});

it('leaves a title the page set itself', async () => {
  const { publishWindowName } = await import('../windowName');
  document.title = 'An open document';
  publishWindowName();
  expect(document.title).toBe('An open document');
});
