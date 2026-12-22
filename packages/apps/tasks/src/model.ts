// The Tasks data model and the pure functions over it: no Duyo, no DOM.
import { formatLocalDate, parseLocalDate, t, tn } from '@pyxis/app-sdk';
// The document shape and STORE name are what users already have on disk (and what Bloom's
// desktop search reads through `filesystem:apps`): do not change them.

export type Priority = 'high' | 'medium' | 'low' | 'none';

export interface Task {
  id: string;
  text: string;
  done: boolean;
  priority?: Priority;
  dueDate?: string; // YYYY-MM-DD
  category?: string;
  notes?: string;
  createdAt: number;
}

export interface TasksDoc {
  tasks: Task[];
}

export const STORE = 'tasks';
export const AUTOSAVE_MS = 600;

export const SMART_LISTS = [
  { id: 'all', label: t('All Tasks') },
  { id: 'today', label: t('Today') },
  { id: 'upcoming', label: t('Upcoming') },
  { id: 'completed', label: t('Completed') },
] as const;

export const CUSTOM_LISTS = [
  { id: 'inbox', label: t('Inbox') },
  { id: 'work', label: t('Work') },
  { id: 'personal', label: t('Personal') },
  { id: 'shopping', label: t('Shopping') },
] as const;

export const ALL_LISTS = [...SMART_LISTS, ...CUSTOM_LISTS] as const;
export type ListId = (typeof ALL_LISTS)[number]['id'];

export type SortOption = 'createdAt' | 'dueDate' | 'priority';

/** The word for a priority; none has no word. */
export function priorityWord(priority?: Priority): string {
  switch (priority) {
    case 'high':
      return t('High');
    case 'medium':
      return t('Medium');
    case 'low':
      return t('Low');
    default:
      return '';
  }
}

/** The word for the list a task is filed under. What is stored is its id, capitalised. */
export function categoryName(category?: string): string {
  const id = (category || 'Inbox').toLowerCase();
  return CUSTOM_LISTS.find((list) => list.id === id)?.label ?? category ?? '';
}

export function newTaskId(): string {
  return Math.random().toString(36).slice(2, 11);
}

// The device's own calendar day. toISOString() is UTC's, which is already tomorrow on an
// evening west of Greenwich (and still yesterday on a morning east of it).
export function getTodayString(): string {
  return formatLocalDate(new Date());
}

export function getTomorrowString(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return formatLocalDate(d);
}

/** A row's title: never blank, so an emptied name still reads as a task. */
export function taskTitle(task: Pick<Task, 'text'>): string {
  return task.text.trim() || t('Untitled task');
}

/** The tasks whose title or notes contain the search (case-insensitive); all of them for none. */
export function searchTasks(tasks: Task[], search: string): Task[] {
  const q = search.trim().toLowerCase();
  if (!q) return tasks;
  return tasks.filter((t) => t.text.toLowerCase().includes(q) || (t.notes ?? '').toLowerCase().includes(q));
}

/** When a task is due, in words; nothing for a task without a day, or a done one. */
export function dueWord(task: Pick<Task, 'dueDate' | 'done'>, today = getTodayString()): string {
  const { dueDate } = task;
  if (!dueDate || task.done) return '';
  if (dueDate === today) return t('Due today');
  if (dueDate === getTomorrowString()) return t('Due tomorrow');
  const day = parseLocalDate(dueDate);
  const date = day ? day.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : dueDate;
  return dueDate < today ? t('Overdue since {date}', { date }) : t('Due {date}', { date });
}

export function isOverdue(task: Pick<Task, 'dueDate' | 'done'>, today = getTodayString()): boolean {
  return !!task.dueDate && !task.done && task.dueDate < today;
}

/** What a row says under the task. `smart` views mix lists, so they name each task's. */
export function captionOf(task: Task, smart: boolean, today = getTodayString()): string {
  if (task.done) return t('Done');
  const words = [dueWord(task, today), smart && categoryName(task.category), task.notes?.trim() && t('Notes')];
  return words.filter(Boolean).join(' · ') || t('No date');
}

/** The open task's Subheader: "Due tomorrow · Work · High priority". */
export function subline(task: Task, today = getTodayString()): string {
  const when = task.done ? t('Done') : dueWord(task, today) || t('No date');
  const level = priorityWord(task.priority);
  return [when, categoryName(task.category), level && t('{level} priority', { level })].filter(Boolean).join(' · ');
}

/** The stream's Subheader. */
export function streamSummary(shown: Task[], list: ListId, search: string): string {
  const query = search.trim();
  const count = shown.length;
  if (query) {
    return count
      ? tn(count, { one: '{count} task matches “{query}”', other: '{count} tasks match “{query}”' }, { query })
      : t('Nothing matches “{query}”', { query });
  }
  if (!count) return t('No tasks yet');
  if (list === 'today' || list === 'upcoming') return tn(count, { one: '{count} task open', other: '{count} tasks open' });
  return t('{done} of {count} done', { done: shown.filter((task) => task.done).length, count });
}

/** The open task after this one in the stream, and its place there: what waits at the right edge. */
export function nextOpen(shown: Task[], selectedId: string | null): { task: Task; at: number } | null {
  const from = shown.findIndex((task) => task.id === selectedId);
  if (from < 0) return null;
  const at = shown.findIndex((task, i) => i > from && !task.done);
  return at < 0 ? null : { task: shown[at]!, at: at + 1 };
}

export type Counts = Record<'all' | 'today' | 'upcoming' | 'completed' | 'inbox' | 'work' | 'personal' | 'shopping' | 'done', number>;

export function countTasks(tasks: Task[], todayStr: string): Counts {
  const inCategory = (t: Task, name: string, fallback = '') =>
    (t.category || fallback).toLowerCase() === name && !t.done;
  return {
    all: tasks.length,
    today: tasks.filter((t) => !t.done && t.dueDate === todayStr).length,
    upcoming: tasks.filter((t) => !t.done && t.dueDate && t.dueDate > todayStr).length,
    completed: tasks.filter((t) => t.done).length,
    inbox: tasks.filter((t) => inCategory(t, 'inbox', 'Inbox')).length,
    work: tasks.filter((t) => inCategory(t, 'work')).length,
    personal: tasks.filter((t) => inCategory(t, 'personal')).length,
    shopping: tasks.filter((t) => inCategory(t, 'shopping')).length,
    done: tasks.filter((t) => t.done).length,
  };
}

/** The tasks a list shows, completed ones last, then by the chosen sort, newest first. */
export function visibleTasks(tasks: Task[], selectedList: ListId, sortBy: SortOption, todayStr: string): Task[] {
  let list = tasks;
  switch (selectedList) {
    case 'all':
      break;
    case 'today':
      list = list.filter((t) => !t.done && t.dueDate === todayStr);
      break;
    case 'upcoming':
      list = list.filter((t) => !t.done && t.dueDate && t.dueDate > todayStr);
      break;
    case 'completed':
      list = list.filter((t) => t.done);
      break;
    case 'inbox':
    case 'work':
    case 'personal':
    case 'shopping':
      list = list.filter((t) => (t.category || 'Inbox').toLowerCase() === selectedList);
      break;
  }

  const priorityWeight: Record<Priority, number> = { high: 3, medium: 2, low: 1, none: 0 };
  return [...list].sort((a, b) => {
    // Completed always sink to bottom
    if (a.done !== b.done) return a.done ? 1 : -1;

    if (sortBy === 'priority') {
      const pDiff = (priorityWeight[b.priority || 'none'] || 0) - (priorityWeight[a.priority || 'none'] || 0);
      if (pDiff !== 0) return pDiff;
    } else if (sortBy === 'dueDate') {
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
    }
    return b.createdAt - a.createdAt;
  });
}

/** What a new task is filed under: the open list when it is one of the three custom ones. */
export function categoryForList(selectedList: ListId): string {
  return ['work', 'personal', 'shopping'].includes(selectedList)
    ? selectedList.charAt(0).toUpperCase() + selectedList.slice(1)
    : 'Inbox';
}
