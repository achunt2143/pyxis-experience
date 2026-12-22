// The Contacts data model and the pure functions over it: no Duyo, DOM only in the vCard downloads.
// The document shape and STORE name are what users already have on disk (and what Bloom's
// desktop search reads through `filesystem:apps`): do not change them.
import { t, tn } from '@pyxis/app-sdk';

export interface Contact {
  id: string;
  name: string;
  email: string;
  phone: string;
  starred?: boolean;
  category?: 'Personal' | 'Work' | 'Family' | 'Other' | string;
  company?: string;
  jobTitle?: string;
  address?: string;
  birthday?: string;
  notes: string;
  updatedAt: number;
}

export interface ContactsDoc {
  contacts: Contact[];
}

export const STORE = 'contacts';
export const AUTOSAVE_MS = 600;

/** The first pane: where to look, then what contacts are filed under. */
export const PLACES = ['All', 'Starred'] as const;
export const CATEGORIES = ['Personal', 'Work', 'Family', 'Other'] as const;
export type CategoryFilter = (typeof PLACES)[number] | (typeof CATEGORIES)[number];

export const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ#'.split('');

/** The words for a place or a category. Its id is what is stored. */
export function categoryName(id: string): string {
  switch (id) {
    case 'All':
      return t('All Contacts');
    case 'Starred':
      return t('Starred');
    case 'Personal':
      return t('Personal');
    case 'Work':
      return t('Work');
    case 'Family':
      return t('Family');
    case 'Other':
      return t('Other');
    default:
      return id;
  }
}

/** A name to show: never blank. */
export function contactName(c: Pick<Contact, 'name'>): string {
  return c.name.trim() || t('Unnamed');
}

/** What a row says under the name: who they are, else how to reach them. */
export function captionOf(c: Contact): string {
  if (c.jobTitle && c.company) return t('{job}, {company}', { job: c.jobTitle, company: c.company });
  return c.company || c.jobTitle || c.email || c.phone || t('No details');
}

/** A contact's Subheader: "Design lead at Lumen Labs · Work · starred". */
export function subline(c: Contact): string {
  const role = c.jobTitle && c.company ? t('{job} at {company}', { job: c.jobTitle, company: c.company }) : c.jobTitle || c.company;
  return [role, categoryName(c.category || 'Personal'), c.starred && t('starred')].filter(Boolean).join(' · ');
}

/** The list's Subheader. */
export function listSummary(shown: number, starred: number, category: string, search: string): string {
  const query = search.trim();
  if (query) return shown ? tn(shown, { one: '{count} contact matches “{query}”', other: '{count} contacts match “{query}”' }, { query }) : t('Nothing matches “{query}”', { query });
  if (!shown) return t('No contacts yet');
  const count = tn(shown, { one: '{count} contact', other: '{count} contacts' });
  return category === 'All' && starred ? t('{contacts}, {count} starred', { contacts: count, count: starred }) : count;
}

/** A new contact belongs where the user is looking: the picked category, starred under Starred. */
export function newContact(filter: string = 'All'): Contact {
  const real = filter !== 'All' && filter !== 'Starred';
  return {
    id: Math.random().toString(36).slice(2, 11),
    name: t('New contact'),
    email: '',
    phone: '',
    starred: filter === 'Starred',
    category: real ? filter : 'Personal',
    company: '',
    jobTitle: '',
    address: '',
    birthday: '',
    notes: '',
    updatedAt: Date.now(),
  };
}

/** The contacts a category and a search show, sorted by name. */
export function filterContacts(contacts: Contact[], search: string, category: CategoryFilter): Contact[] {
  const q = search.trim().toLowerCase();
  let list = contacts;
  if (category === 'Starred') {
    list = list.filter((c) => c.starred);
  } else if (category !== 'All') {
    list = list.filter((c) => (c.category || 'Personal') === category);
  }
  if (q) {
    list = list.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.phone || '').includes(q) ||
        (c.company && c.company.toLowerCase().includes(q)) ||
        (c.address && c.address.toLowerCase().includes(q))
    );
  }
  return [...list].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

export function categoryCounts(contacts: Contact[]): Record<string, number> {
  const counts: Record<string, number> = { All: contacts.length, Starred: contacts.filter((c) => c.starred).length };
  for (const cat of CATEGORIES) {
    counts[cat] = contacts.filter((c) => (c.category || 'Personal') === cat).length;
  }
  return counts;
}

/** Contacts grouped under their initial for the A-Z sections; anything else under '#', which sorts last. */
export function groupByLetter(contacts: Contact[]): Array<{ letter: string; contacts: Contact[] }> {
  const groups: Record<string, Contact[]> = {};
  for (const c of contacts) {
    const firstChar = (c.name || '').trim().charAt(0).toUpperCase();
    const letter = /[A-Z]/.test(firstChar) ? firstChar : '#';
    (groups[letter] ??= []).push(c);
  }
  return Object.keys(groups)
    .sort((a, b) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)))
    .map((letter) => ({ letter, contacts: groups[letter] }));
}

/** A vCard text value, escaped as RFC 6350 §3.4 asks (backslash, comma, semicolon, newline). */
function vcardText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

export function vcardOf(c: Contact): string {
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${vcardText(c.name)}`,
    c.email ? `EMAIL:${vcardText(c.email)}` : '',
    c.phone ? `TEL:${vcardText(c.phone)}` : '',
    c.company ? `ORG:${vcardText(c.company)}` : '',
    c.jobTitle ? `TITLE:${vcardText(c.jobTitle)}` : '',
    c.address ? `ADR:;;${vcardText(c.address)};;;;` : '',
    c.birthday ? `BDAY:${c.birthday}` : '',
    c.category ? `CATEGORIES:${vcardText(c.category)}` : '',
    c.notes ? `NOTE:${vcardText(c.notes)}` : '',
    'END:VCARD',
  ]
    .filter(Boolean)
    .join('\r\n');
}

function unescapeVcard(value: string): string {
  return value.replace(/\\([\\,;nN])/g, (_m, ch: string) => (ch === 'n' || ch === 'N' ? '\n' : ch));
}

/** Splits on separators not escaped with a backslash. */
function splitUnescaped(value: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]!;
    if (ch === '\\' && i + 1 < value.length) {
      cur += ch + value[i + 1];
      i++;
    } else if (ch === sep) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/** `YYYYMMDD` or `YYYY-MM-DD` (time and zone dropped); anything else is not a birthday. */
function vcardDate(value: string): string {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(value.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

/**
 * The contacts in a .vcf file (vCard 2.1, 3.0 and 4.0, as phones and other address books
 * write them): folded lines unfolded, parameters and groups ignored, the first of each
 * field kept. A card with no name and no way to reach them is skipped.
 */
export function parseVCards(text: string): Contact[] {
  const lines = text.replace(/\r\n|\r/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const out: Contact[] = [];
  let card: Contact | null = null;
  for (const line of lines) {
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const head = line.slice(0, colon);
    const value = line.slice(colon + 1);
    const prop = head.split(';')[0]!.split('.').pop()!.toUpperCase();
    if (prop === 'BEGIN' && value.trim().toUpperCase() === 'VCARD') {
      card = { ...newContact(), name: '', category: 'Personal' };
      continue;
    }
    if (!card) continue;
    if (prop === 'END') {
      if (card.name || card.email || card.phone) {
        if (!card.name) card.name = card.email || card.phone;
        out.push(card);
      }
      card = null;
      continue;
    }
    const text = unescapeVcard(value).trim();
    switch (prop) {
      case 'FN':
        // The formatted name wins over one assembled from N, whichever comes first.
        if (text) card.name = text;
        break;
      case 'N':
        if (!card.name) {
          const [family = '', given = ''] = splitUnescaped(value, ';').map((p) => unescapeVcard(p).trim());
          card.name = [given, family].filter(Boolean).join(' ');
        }
        break;
      case 'EMAIL':
        card.email ||= text;
        break;
      case 'TEL':
        card.phone ||= text.replace(/^tel:/i, '');
        break;
      case 'ORG':
        card.company ||= unescapeVcard(splitUnescaped(value, ';')[0] ?? '').trim();
        break;
      case 'TITLE':
        card.jobTitle ||= text;
        break;
      case 'ADR':
        card.address ||= splitUnescaped(value, ';')
          .map((p) => unescapeVcard(p).trim())
          .filter(Boolean)
          .join(', ');
        break;
      case 'BDAY':
        card.birthday ||= vcardDate(value);
        break;
      case 'CATEGORIES': {
        const first = unescapeVcard(splitUnescaped(value, ',')[0] ?? '').trim();
        const known = CATEGORIES.find((c) => c.toLowerCase() === first.toLowerCase());
        if (known) card.category = known;
        break;
      }
      case 'NOTE':
        card.notes ||= unescapeVcard(value);
        break;
    }
  }
  return out;
}

function download(text: string, filename: string) {
  const blob = new Blob([text], { type: 'text/vcard' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportVCard(contact: Contact) {
  download(vcardOf(contact), `${(contact.name || 'contact').replace(/[^a-z0-9]/gi, '_').toLowerCase()}.vcf`);
}

export function exportAllVCards(contacts: Contact[]) {
  download(contacts.map(vcardOf).join('\r\n\r\n'), 'pyxis_contacts_all.vcf');
}
