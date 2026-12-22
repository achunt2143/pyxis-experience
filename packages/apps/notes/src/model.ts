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

export const CATEGORIES = ['All', 'Pinned', 'Personal', 'Work', 'Ideas', 'General'] as const;
export type CategoryFilter = (typeof CATEGORIES)[number];

/** What a note can be filed under (the editor's dropdown). */
export const NOTE_CATEGORIES = ['General', 'Personal', 'Work', 'Ideas'] as const;

// The divider belongs to the visible sequence, after pins and today's notes.
// Use local midnight so the boundary survives time zones and daylight saving.
export function earlierIndex(notes: readonly Note[], now = new Date()): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const first = notes.findIndex(note => !note.pinned && note.updatedAt < midnight);
  return first > 0 ? first : -1;
}

// Reuse the formatters while the user types and the list refreshes.
const noteTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const noteDay = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

export function formatNoteStamp(ts: number): string {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  return date.toDateString() === new Date().toDateString() ? noteTime.format(date) : noteDay.format(date);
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

export function formatRelativeDate(ts: number): string {
  const diffMs = Date.now() - ts;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return t('Just now');
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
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

/** Note counts per filter pill. */
export function categoryCounts(notes: readonly Note[]): Record<string, number> {
  const counts: Record<string, number> = {
    All: notes.length,
    Pinned: notes.filter((n) => n.pinned).length,
  };
  for (const cat of CATEGORIES) {
    if (cat !== 'All' && cat !== 'Pinned') {
      counts[cat] = notes.filter((n) => (n.category || 'General') === cat).length;
    }
  }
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

export function bodyStats(body: string): string {
  const words = body ? body.trim().split(/\s+/).filter(Boolean).length : 0;
  return [
    tn(words, { one: '{count} word', other: '{count} words' }),
    tn(body ? body.length : 0, { one: '{count} character', other: '{count} characters' }),
  ].join(' · ');
}
