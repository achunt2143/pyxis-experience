// The Tasks data model and the pure functions over it: no Duyo, no DOM.
import { formatLocalDate, t } from '@pyxis/app-sdk';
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

export const SORT_OPTIONS = [
  { value: 'createdAt', label: t('Date Added') },
  { value: 'dueDate', label: t('Due Date') },
  { value: 'priority', label: t('Priority') },
];

export const CATEGORY_OPTIONS = [
  { value: 'Inbox', label: t('Inbox') },
  { value: 'Work', label: t('Work') },
  { value: 'Personal', label: t('Personal') },
  { value: 'Shopping', label: t('Shopping') },
];

export const PRIORITY_CONFIG: Record<Priority, { label: string; color: string }> = {
  high: { label: t('High'), color: 'color-mix(in srgb, var(--mochi-error) 48%, var(--mochi-text))' },
  medium: { label: t('Medium'), color: 'color-mix(in srgb, var(--mochi-warning) 58%, var(--mochi-text))' },
  low: { label: t('Low'), color: 'color-mix(in srgb, var(--mochi-primary) 70%, var(--mochi-text))' },
  none: { label: t('None'), color: 'var(--mochi-text-muted)' },
};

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

export function fmtDisplayDate(dateStr?: string, todayStr = getTodayString()): string {
  if (!dateStr) return '';
  if (dateStr === todayStr) return 'Today';
  const tomorrowStr = getTomorrowString();
  if (dateStr === tomorrowStr) return 'Tomorrow';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
  return dateStr;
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

// ---- Pills: quick-add chips -------------------------

export interface PillItem {
  id: string;
  label: string;
  active: boolean;
}

export function datePills(date: string, today: string, tomorrow: string): PillItem[] {
  return [
    { id: 'today', label: t('Today'), active: date === today },
    { id: 'tomorrow', label: t('Tomorrow'), active: date === tomorrow },
  ];
}

export function priorityPills(current: Priority): PillItem[] {
  const levels: Priority[] = ['low', 'medium', 'high'];
  return levels.map(id => ({ id, label: PRIORITY_CONFIG[id].label, active: id === current }));
}
