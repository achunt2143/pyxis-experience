// The Notes data model and the pure functions over it: no Duyo, no DOM except exportNote.
// The document shape and STORE name are what users already have on disk: do not change them.
import { t, tn } from '@pyxis/app-sdk';

export interface Note {
  id: string;
  title: string;
  body: string;
  pinned?: boolean;
  category?: 'Personal' | 'Work' | 'Ideas' | 'General' | string;
  updatedAt: number;
}

export interface NotesDoc {
  notes: Note[];
}

export const STORE = 'notes';
export const AUTOSAVE_MS = 500;

/** The first pane: where to look, then what notes are filed under. */
export const PLACES = ['All', 'Pinned'] as const;
export const CATEGORIES = ['Personal', 'Work', 'Ideas', 'General'] as const;
export type CategoryFilter = (typeof PLACES)[number] | (typeof CATEGORIES)[number];

/** The words for a place or a category. Its id is what is stored. */
export function categoryName(id: string): string {
  switch (id) {
    case 'All':
      return t('All Notes');
    case 'Pinned':
      return t('Pinned');
    case 'Personal':
      return t('Personal');
    case 'Work':
      return t('Work');
    case 'Ideas':
      return t('Ideas');
    case 'General':
      return t('General');
    default:
      return id;
  }
}

/**
 * Where a divider goes, and its word: pinned notes, then today's, then the earlier ones.
 * The first notes in the list need a word only when they are the pinned ones. Local
 * midnight is the line, so it holds across time zones and daylight saving.
 */
export function groupStarts(notes: readonly Note[], category: string, now = new Date()): Map<number, string> {
  const starts = new Map<number, string>();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const loose = category === 'Pinned' ? 0 : notes.findIndex((note) => !note.pinned);
  if (category !== 'Pinned' && notes[0]?.pinned) {
    starts.set(0, t('Pinned'));
    if (loose > 0 && notes[loose]!.updatedAt >= midnight) starts.set(loose, t('Today'));
  }
  const earlier = notes.findIndex((note, i) => loose >= 0 && i >= loose && note.updatedAt < midnight);
  if (earlier > 0) starts.set(earlier, t('Earlier'));
  return starts;
}

export function newNote(category: string = 'General'): Note {
  return {
    id: Math.random().toString(36).slice(2, 11),
    title: '',
    body: '',
    pinned: category === 'Pinned',
    category: category === 'All' || category === 'Pinned' ? 'General' : category,
    updatedAt: Date.now(),
  };
}

const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

/** When, in a row: "12m ago". */
export function formatRelativeDate(ts: number, now = Date.now()): string {
  const minutes = Math.floor((now - ts) / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (minutes < 1) return t('Just now');
  if (minutes < 60) return t('{count}m ago', { count: minutes });
  if (hours < 24) return t('{count}h ago', { count: hours });
  if (days === 1) return t('Yesterday');
  if (days < 7) return t('{count}d ago', { count: days });
  return day.format(new Date(ts));
}

/** The note's Subheader: "Work · edited 12m ago · 312 words". */
export function subline(note: Note, now = Date.now()): string {
  const words = note.body.trim() ? note.body.trim().split(/\s+/).length : 0;
  const when = now - note.updatedAt < 60_000 ? t('edited just now') : t('edited {when}', { when: formatRelativeDate(note.updatedAt, now) });
  return [categoryName(note.category || 'General'), when, tn(words, { one: '{count} word', other: '{count} words' })].join(' · ');
}

/** The list's Subheader. */
export function listSummary(shown: number, pinned: number, category: string, search: string): string {
  const query = search.trim();
  if (query) return shown ? tn(shown, { one: '{count} note matches “{query}”', other: '{count} notes match “{query}”' }, { query }) : t('Nothing matches “{query}”', { query });
  if (!shown) return t('No notes yet');
  const count = tn(shown, { one: '{count} note', other: '{count} notes' });
  return category === 'All' && pinned ? t('{notes}, {count} pinned', { notes: count, count: pinned }) : count;
}

export function exportNote(note: Note) {
  const content = note.title.trim() ? `# ${note.title}\n\n${note.body}` : note.body;
  const blob = new Blob([content], { type: 'text/markdown' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${displayTitle(note).slice(0, 96).replace(/[^a-z0-9]/gi, '_').toLowerCase()}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

/** How many notes each place holds. */
export function categoryCounts(notes: readonly Note[]): Record<string, number> {
  const counts: Record<string, number> = {
    All: notes.length,
    Pinned: notes.filter((n) => n.pinned).length,
  };
  for (const cat of CATEGORIES) counts[cat] = notes.filter((n) => (n.category || 'General') === cat).length;
  return counts;
}

/** The notes the list shows: category, then search, then pinned first and newest first. */
export function filterNotes(notes: readonly Note[], search: string, category: CategoryFilter | string): Note[] {
  const q = search.trim().toLowerCase();
  let list = notes;

  if (category === 'Pinned') {
    list = list.filter((n) => n.pinned);
  } else if (category !== 'All') {
    list = list.filter((n) => (n.category || 'General') === category);
  }

  if (q) {
    list = list.filter((n) => displayTitle(n).toLowerCase().includes(q) || n.body.toLowerCase().includes(q));
  }

  return [...list].sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt - a.updatedAt;
  });
}

/** A row's one-line preview of the body. */
export function snippetOf(body: string): string {
  return body.replace(/^[#\s*_-]+/gm, '').trim().slice(0, 90);
}

/** A first nonblank body line is a provisional label until a real title is supplied. */
export function displayTitle(note: Note): string {
  if (note.title.trim()) return note.title;
  return note.body.split(/\r?\n/).map((line) => line.trim()).find(Boolean) || t('New note');
}

/** What is left for the snippet once the first line has stood in for a missing title. */
export function bodyBelowTitle(note: Note): string {
  return note.title.trim() ? note.body : note.body.trimStart().replace(/^[^\n]*\n?/, '');
}
