// @vitest-environment jsdom
import { act, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { captionOf, getTodayString, getTomorrowString, nextOpen, streamSummary, subline, type Task } from '../model';
import {
  $,
  $$,
  button,
  choice,
  click,
  draftInput,
  mountTasks,
  nameInput,
  notesArea,
  place,
  rowTexts,
  rows,
  seedTask,
  storage,
  stubCanvas,
  stubWidth,
  type,
  type Mounted,
} from './testUtils';

vi.mock('../../../../app-sdk/src/appStorage', () => ({
  loadAppData: async () => structuredClone(storage.doc),
  saveAppData: async (_store: string, data: { tasks: Task[] }) => {
    storage.saves.push(structuredClone(data));
    return !storage.fail;
  },
}));
vi.mock('../../../../app-sdk/src/usePyxisTheme', () => ({ usePyxisTheme: () => 'light' }));

stubCanvas();
beforeEach(() => stubWidth());

const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

let m: Mounted | undefined;
afterEach(() => {
  m?.unmount();
  m = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const today = () => getTodayString();
const open = (host: HTMLElement, text: string) => click($(rows(host).find((r) => r.textContent?.includes(text))!, '.tasks-open')!);
const inspectorOpen = (host: HTMLElement) => !!nameInput(host);
const countFor = (host: HTMLElement, id: string) => place(host, id).getAttribute('aria-label');
const submit = (host: HTMLElement) => act(() => void fireEvent.submit($(host, 'form')!));

describe('Tasks: loading and views', () => {
  it('says it in words: captions, Subheaders and what comes next', () => {
    const now = '2030-01-31';
    const t = seedTask(0, { dueDate: '2030-01-31', category: 'Work', priority: 'high', notes: 'x' });
    expect(captionOf(t, true, now)).toBe('Due today · Work · Notes');
    expect(captionOf(t, false, now)).toBe('Due today · Notes');
    expect(captionOf(seedTask(0), false, now)).toBe('No date');
    expect(captionOf({ ...t, done: true }, true, now)).toBe('Done');
    expect(captionOf({ ...t, dueDate: '2029-11-27' }, false, now)).toContain('Overdue since');
    expect(subline(t, now)).toBe('Due today · Work · High priority');
    const list = [seedTask(0), seedTask(1), seedTask(2, { done: true })];
    expect(streamSummary(list, 'all', '')).toBe('1 of 3 done');
    expect(streamSummary(list.slice(0, 2), 'today', '')).toBe('2 tasks open');
    expect(streamSummary([], 'all', 'zz')).toBe('Nothing matches “zz”');
    expect(nextOpen(list, 't0')).toMatchObject({ task: { id: 't1' }, at: 2 });
    expect(nextOpen(list, 't1')).toBeNull();
  });

  it('lists stored tasks newest first, done ones last, with nothing selected', async () => {
    m = await mountTasks([
      seedTask(0),
      seedTask(1, { done: true }),
      seedTask(2),
    ]);
    expect(rowTexts(m.host)).toEqual(['Task number 2', 'Task number 0', 'Task number 1']);
    expect(inspectorOpen(m.host)).toBe(false);
    expect(m.host.textContent).toContain('All Tasks');
    expect(m.host.textContent).toContain('1 of 3 done');
  });

  it('empty store shows the empty message', async () => {
    m = await mountTasks([]);
    expect(rows(m.host)).toEqual([]);
    expect(m.host.textContent).toContain('Type a task below and press Enter');
  });

  it('shows a spinner until the load lands', async () => {
    storage.doc = { tasks: [seedTask(0)] };
    const { mountDuyoApp } = await import('@pyxis/app-sdk/duyo');
    const host = document.createElement('div');
    document.body.appendChild(host);
    let app!: ReturnType<typeof mountDuyoApp>;
    act(() => {
      app = mountDuyoApp('Tasks.App', { element: host });
    });
    expect(app.root.get('loaded')).toBe(false);
    await act(async () => {});
    expect(app.root.get('loaded')).toBe(true);
    act(() => app.unmount());
    host.remove();
  });

  it('counts per view and list, and filters on tap', async () => {
    m = await mountTasks([
      seedTask(0, { dueDate: today() }),
      seedTask(1, { dueDate: '2999-01-01' }),
      seedTask(2, { category: 'Work' }),
      seedTask(3, { category: 'Work', done: true }),
    ]);
    expect(countFor(m.host, 'all')).toBe('All Tasks, 4');
    expect(countFor(m.host, 'today')).toBe('Today, 1 due today');
    expect(countFor(m.host, 'upcoming')).toBe('Upcoming, 1');
    expect(countFor(m.host, 'completed')).toBe('Completed, 1');
    expect(countFor(m.host, 'inbox')).toBe('Inbox, 2');
    expect(countFor(m.host, 'work')).toBe('Work, 1');
    click(place(m.host, 'work'));
    expect(rowTexts(m.host)).toEqual(['Task number 2', 'Task number 3']);
    expect(m.host.textContent).toContain('1 of 2 done');
    click(place(m.host, 'completed'));
    expect(rowTexts(m.host)).toEqual(['Task number 3']);
    click(place(m.host, 'today'));
    expect(rowTexts(m.host)).toEqual(['Task number 0']);
  });

  it('sorts by priority and by due date', async () => {
    m = await mountTasks([
      seedTask(0, { priority: 'low', dueDate: '2030-01-03' }),
      seedTask(1, { priority: 'high' }),
      seedTask(2, { priority: 'medium', dueDate: '2030-01-01' }),
    ]);
    const sort = m.app.root.$['stream']!.$['sort']!;
    act(() => {
      sort.set('value', 'priority');
      sort.doChange({ value: 'priority' });
    });
    expect(rowTexts(m.host)).toEqual(['Task number 1', 'Task number 2', 'Task number 0']);
    act(() => sort.doChange({ value: 'dueDate' }));
    expect(rowTexts(m.host)).toEqual(['Task number 2', 'Task number 0', 'Task number 1']);
  });

  it('the next open task waits at the right edge, and opening it selects it', async () => {
    m = await mountTasks([seedTask(0), seedTask(1), seedTask(2, { done: true })]);
    const stack = m.app.root.$['stack']!;
    open(m.host, 'Task number 1');
    expect(stack.get('upcoming')).toBe('nextPanel');
    click($(m.host, 'button[aria-label^="Open the next open task, Task number 0"]')!);
    expect(nameInput(m.host).value).toBe('Task number 0');
    // Nothing open is left after it.
    expect([stack.get('activeIndex'), stack.get('upcoming')]).toEqual([2, '']);
  });

  it('one pane at a time: a list shows its tasks, with the open one waiting at the edge', async () => {
    stubWidth(390);
    m = await mountTasks([seedTask(0), seedTask(1)]);
    const stack = m.app.root.$['stack']!;
    open(m.host, 'Task number 0');
    expect([stack.get('activeIndex'), stack.get('upcoming')]).toEqual([2, '']);
    click(place(m.host, 'inbox'));
    expect([stack.get('activeIndex'), stack.get('upcoming')]).toEqual([1, 'inspectorPanel']);
    click($(m.host, 'button[aria-label="Open Task number 0"]')!);
    expect(stack.get('activeIndex')).toBe(2);
  });
});

describe('Tasks: quick add', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });

  it('adds on submit into Inbox, opens it in the inspector, saves after 600 ms, clears the draft', async () => {
    m = await mountTasks([]);
    const add = $(m.host, 'button[type="submit"]') as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    type(draftInput(m.host), '  Buy milk ');
    expect(add.disabled).toBe(false);
    submit(m.host);
    expect(rowTexts(m.host)).toEqual(['Buy milk']);
    expect(draftInput(m.host).value).toBe('');
    expect(nameInput(m.host).value).toBe('Buy milk');
    expect(m.host.textContent).toContain('Saving…'.slice(0, 6));
    expect(storage.saves).toEqual([]);
    await advance(600);
    expect(storage.saves.length).toBe(1);
    expect(storage.saves[0]!.tasks[0]).toMatchObject({ text: 'Buy milk', done: false, priority: 'none', category: 'Inbox' });
  });

  it('ignores an empty draft', async () => {
    m = await mountTasks([]);
    type(draftInput(m.host), '   ');
    submit(m.host);
    expect(rows(m.host)).toEqual([]);
  });

  it('the choices over the field set the due date and priority, for that task only', async () => {
    m = await mountTasks([]);
    const options = m.app.root.$['stream']!.$['draftOptions']!;
    expect(options.getShowing()).toBe(false);
    type(draftInput(m.host), 'Plan');
    expect(options.getShowing()).toBe(true);
    click(choice(m.host, 'New task due date', 'Tomorrow'));
    click(choice(m.host, 'New task priority', 'High'));
    submit(m.host);
    await advance(600);
    expect(storage.saves[0]!.tasks[0]).toMatchObject({ dueDate: getTomorrowString(), priority: 'high' });
    type(draftInput(m.host), 'Other');
    expect(choice(m.host, 'New task priority', 'None').getAttribute('aria-checked')).toBe('true');
    submit(m.host);
    await advance(600);
    expect(storage.saves[1]!.tasks[0]).toMatchObject({ text: 'Other', priority: 'none' });
    expect(storage.saves[1]!.tasks[0]!.dueDate).toBeUndefined();
  });

  it('files into the open custom list, and Today gets today as due date', async () => {
    m = await mountTasks([]);
    click(place(m.host, 'shopping'));
    type(draftInput(m.host), 'Eggs');
    submit(m.host);
    click(place(m.host, 'today'));
    type(draftInput(m.host), 'Call');
    submit(m.host);
    await advance(600);
    const saved = storage.saves.at(-1)!.tasks;
    expect(saved.find((t) => t.text === 'Eggs')!.category).toBe('Shopping');
    expect(saved.find((t) => t.text === 'Call')).toMatchObject({ category: 'Inbox', dueDate: today() });
  });
});

describe('Tasks: stream and inspector', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });

  it('toggling the checkbox completes without opening the inspector', async () => {
    m = await mountTasks([seedTask(0), seedTask(1)]);
    const box = $$(rows(m.host)[0]!, 'input[type="checkbox"], [role="checkbox"], button')[0]!;
    click(box);
    await advance(600);
    expect(storage.saves.at(-1)!.tasks.filter((t) => t.done).map((t) => t.id).length).toBe(1);
    expect(inspectorOpen(m.host)).toBe(false);
  });

  it('opens the inspector on a row, edits name, notes, priority, category; saves', async () => {
    m = await mountTasks([seedTask(0)]);
    open(m.host, 'Task number 0');
    expect(nameInput(m.host).value).toBe('Task number 0');
    type(nameInput(m.host), 'Renamed');
    type(notesArea(m.host), 'details');
    click(choice(m.host, 'Priority', 'Medium'));
    const category = m.app.root.$['inspector']!.$['category']!;
    act(() => category.doChange({ value: 'Work' }));
    expect(rowTexts(m.host)).toEqual(['Renamed']);
    await advance(600);
    expect(storage.saves.at(-1)!.tasks[0]).toMatchObject({
      text: 'Renamed',
      notes: 'details',
      priority: 'medium',
      category: 'Work',
    });
    expect(m.host.textContent).toContain('Saved');
  });

  it('the due date picker writes an ISO date', async () => {
    m = await mountTasks([seedTask(0)]);
    open(m.host, 'Task number 0');
    act(() => m!.app.root.$['inspector']!.$['due']!.doChange({ value: new Date('2031-05-04T12:00:00Z') }));
    await advance(600);
    expect(storage.saves.at(-1)!.tasks[0]!.dueDate).toBe('2031-05-04');
  });

  it('the priority shown is the open task\'s, not the last one\'s', async () => {
    m = await mountTasks([seedTask(0, { priority: 'high' }), seedTask(1)]);
    const on = (label: string) => choice(m!.host, 'Priority', label).getAttribute('aria-checked');
    open(m.host, 'Task number 0');
    expect([on('High'), on('None')]).toEqual(['true', 'false']);
    open(m.host, 'Task number 1');
    expect([on('High'), on('None')]).toEqual(['false', 'true']);
  });

  it('Escape closes the open task', async () => {
    m = await mountTasks([seedTask(0)]);
    open(m.host, 'Task number 0');
    act(() => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(inspectorOpen(m.host)).toBe(false);
  });

  it('delete asks first, then removes the task and closes the inspector', async () => {
    m = await mountTasks([seedTask(0), seedTask(1)]);
    open(m.host, 'Task number 0');
    click(button(m.host, 'Delete Task'));
    expect(document.body.textContent).toContain('The task is removed from Pyxis storage.');
    expect(document.body.textContent).toContain('Task number 0');
    expect(rows(m.host).length).toBe(2);
    click($$(document.body, 'button').filter((b) => b.textContent === '(Delete Task)').at(-1)!);
    expect(rowTexts(m.host)).toEqual(['Task number 1']);
    expect(inspectorOpen(m.host)).toBe(false);
    await advance(600);
    expect(storage.saves.at(-1)!.tasks.map((t) => t.id)).toEqual(['t1']);
  });

  it('cancelling a dialog does not close the app (no close message to the shell)', async () => {
    const post = vi.spyOn(window, 'close').mockImplementation(() => {});
    m = await mountTasks([seedTask(0)]);
    open(m.host, 'Task number 0');
    click(button(m.host, 'Delete Task'));
    click($$(document.body, 'button').filter((b) => b.textContent === '(Cancel)').at(-1)!);
    expect(post).not.toHaveBeenCalled();
    expect(rows(m.host).length).toBe(1);
  });

  it('Clear done is offered only with completed tasks and clears them after confirming', async () => {
    m = await mountTasks([seedTask(0), seedTask(1, { done: true }), seedTask(2, { done: true })]);
    const clear = m.app.root.$['stream']!.$['clearButton']!;
    expect(clear.getShowing()).toBe(true);
    click(button(m.host, 'Clear Done'));
    expect(document.body.textContent).toContain('Clear 2 completed tasks?');
    click($$(document.body, 'button').filter((b) => b.textContent === '(Clear Done)').at(-1)!);
    expect(rowTexts(m.host)).toEqual(['Task number 0']);
    expect(clear.getShowing()).toBe(false);
    await advance(600);
    expect(storage.saves.at(-1)!.tasks.map((t) => t.id)).toEqual(['t0']);
  });

  it('flags overdue and due-today rows', async () => {
    m = await mountTasks([seedTask(0, { dueDate: '2001-01-01' }), seedTask(1, { dueDate: today() })]);
    expect(m.host.textContent).toContain('Overdue since');
    expect(m.host.textContent).toContain('Due today');
  });

  it('flushes a pending save when the app is destroyed', async () => {
    m = await mountTasks([seedTask(0)]);
    open(m.host, 'Task number 0');
    type(nameInput(m.host), 'Late');
    expect(storage.saves).toEqual([]);
    m.unmount();
    m = undefined;
    expect(storage.saves.at(-1)!.tasks[0]!.text).toBe('Late');
  });
});

describe('Tasks: Wave B fixes', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  });

  it("today is the device's calendar day, not UTC's", async () => {
    vi.setSystemTime(new Date(2030, 0, 31, 23, 30));
    const { getTodayString, getTomorrowString } = await import('../model');
    expect(getTodayString()).toBe('2030-01-31');
    expect(getTomorrowString()).toBe('2030-02-01');
  });

  it('the due date shows as that local day, a pick stores that day, and Clear removes it', async () => {
    m = await mountTasks([seedTask(0, { dueDate: '2031-05-04' })]);
    open(m.host, 'Task number 0');
    const due = m.app.root.$['inspector']!.$['due']!;
    const shown = due.get('value') as Date;
    expect([shown.getFullYear(), shown.getMonth(), shown.getDate()]).toEqual([2031, 4, 4]);
    act(() => due.doChange({ value: new Date(2032, 2, 1) }));
    await advance(600);
    expect(storage.saves.at(-1)!.tasks[0]!.dueDate).toBe('2032-03-01');
    click($(m.host, 'button[aria-label="Clear Due Date"]') ?? $(m.host, '[title="Clear Due Date"] button')!);
    await advance(600);
    expect(storage.saves.at(-1)!.tasks[0]!.dueDate).toBeUndefined();
  });

  it('an emptied name is not saved: the task keeps its last name', async () => {
    m = await mountTasks([seedTask(0)]);
    open(m.host, 'Task number 0');
    type(nameInput(m.host), '   ');
    await advance(600);
    expect(storage.saves).toEqual([]);
    expect(rowTexts(m.host)).toEqual(['Task number 0']);
  });

  it('the title is one paragraph: Enter finishes it, a pasted break is a space, an emptied one comes back', async () => {
    m = await mountTasks([seedTask(0)]);
    open(m.host, 'Task number 0');
    act(() => nameInput(m!.host).focus());
    type(nameInput(m.host), 'Task number 0\n');
    expect(document.activeElement).not.toBe(nameInput(m.host));
    expect(nameInput(m.host).value).toBe('Task number 0');
    type(nameInput(m.host), 'Buy milk\nand bread');
    expect(rowTexts(m.host)).toEqual(['Buy milk and bread']);
    act(() => nameInput(m!.host).focus());
    type(nameInput(m.host), '');
    act(() => nameInput(m!.host).blur());
    expect(nameInput(m.host).value).toBe('Buy milk and bread');
  });

  it('a failed save never says Saved: it shows the error, and Retry writes again', async () => {
    m = await mountTasks([seedTask(0)]);
    open(m.host, 'Task number 0');
    storage.fail = true;
    type(nameInput(m.host), 'Renamed');
    await advance(600);
    const saved = () => $(m!.host, '.px-save')!.textContent;
    // One line, on the pane in front.
    expect($$(m.host, '[role="alert"]')).toHaveLength(1);
    expect(saved()).toBe('');
    storage.fail = false;
    click($$(m.host, 'button').find((b) => b.textContent?.includes('Retry'))!);
    await advance(0);
    expect(storage.saves.at(-1)!.tasks[0]!.text).toBe('Renamed');
    expect($(m.host, '[role="alert"]')).toBeNull();
    expect(saved()).toBe('Saved');
  });

  it('search narrows the stream by title and notes, and Escape clears it', async () => {
    m = await mountTasks([seedTask(0), seedTask(1, { notes: 'call the plumber' }), seedTask(2)]);
    const search = $(m.host, 'input[aria-label="Search tasks…"]') as HTMLInputElement;
    type(search, 'plumber');
    expect(rowTexts(m.host)).toEqual(['Task number 1']);
    type(search, 'number 2');
    expect(rowTexts(m.host)).toEqual(['Task number 2']);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(search.value).toBe('');
    expect(rows(m.host).length).toBe(3);
  });

  it('in the narrow layout quick add stays in the stream, with the field still focused', async () => {
    stubWidth(390);
    m = await mountTasks([]);
    type(draftInput(m.host), 'First');
    submit(m.host);
    expect(rowTexts(m.host)).toEqual(['First']);
    expect(inspectorOpen(m.host)).toBe(false);
    expect(document.activeElement).toBe(draftInput(m.host));
  });

  it('Ctrl+N puts the keyboard in the quick-add field', async () => {
    m = await mountTasks([seedTask(0)]);
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', ctrlKey: true, bubbles: true }));
    });
    expect(document.activeElement).toBe(draftInput(m.host));
  });
});
