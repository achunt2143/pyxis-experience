import { t } from '@pyxis/app-sdk';
import { initials, monogramFill } from '@pyxis/app-sdk/marks';
import { useLayoutEffect, useRef } from 'react';
import { adaptIsland } from '@pyxis/app-sdk/duyo';
import { Star } from 'lucide-react';
import { Avatar, IndexBar, Item, List, ListHeader } from 'remochi';
import { ALPHABET, groupByLetter, type Contact } from './model';
import { registerIsland } from './islands';

interface DirectoryProps {
  contacts: Contact[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * The contact directory: A-Z sections of rows plus the scrubber rail. One adapted React
 * island, not a node per contact, so a large address book costs one node in the runtime
 * (every Duyo change re-renders the whole runtime tree, so this must stay lean).
 */
export function DirectoryView({ contacts, selectedId, onSelect }: DirectoryProps) {
  const groups = groupByLetter(contacts);
  // Give identical or missing names a second line without crowding the whole directory.
  const nameCounts = new Map<string, number>();
  const keyFor = (name: string) => name.trim().toLocaleLowerCase();
  for (const { name } of contacts) {
    const key = keyFor(name);
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
  const activeLetters = new Set(groups.map((g) => g.letter));
  // Looked up inside this island only: a second Contacts window has the same section ids.
  const scrollRef = useRef<HTMLDivElement>(null);
  // Adding or renaming a contact can move it into a different letter group.
  const selectedIndex = contacts.findIndex(c => c.id === selectedId);
  const selectedLetter = contacts[selectedIndex]?.name?.trim().charAt(0).toUpperCase();
  useLayoutEffect(() => {
    if (selectedIndex < 0) return;
    const list = scrollRef.current?.querySelector<HTMLElement>('.mochi-list');
    const row = list?.querySelector('.mochi-item.selected');
    if (!list || !row) return;
    row.scrollIntoView?.({ block: 'nearest' });
    if (typeof ResizeObserver === 'undefined') return;
    // Keep a visible selection in frame when the window gets shorter. Leave a
    // directory that the user deliberately scrolled elsewhere alone.
    let height = list.clientHeight;
    const observer = new ResizeObserver(() => {
      const next = list.clientHeight;
      if (next < height) {
        const bottom = row.getBoundingClientRect().bottom - list.getBoundingClientRect().top;
        if (bottom > next && bottom <= height + 1) list.scrollTop += bottom - next;
      }
      height = next;
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [selectedId, selectedIndex, selectedLetter]);

  const scrollToLetter = (letter: string) => {
    scrollRef.current
      ?.querySelector(`[data-letter="${letter}"]`)
      ?.scrollIntoView?.({
        behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        block: 'start',
      });
  };
  return (
    <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', position: 'relative', height: '100%' }}>
      <div ref={scrollRef} className="contacts-scroll" style={{ flex: 1, minWidth: 0, overflowY: 'auto', overflowX: 'hidden', minHeight: 0, padding: '4px 0 12px' }}>
        <List>
          {groups.map(({ letter, contacts: group }) => (
            <div key={letter} id={`letter-group-${letter}`} data-letter={letter} style={{ scrollMarginTop: '8px' }}>
              <ListHeader>{letter}</ListHeader>
              {group.map((c) => (
                <Item
                  key={c.id}
                  title={c.name.trim() || t('Unnamed')}
                  subtitle={!c.name.trim() || (nameCounts.get(keyFor(c.name)) ?? 0) > 1
                    ? c.email || c.phone || c.company : undefined}
                  selected={c.id === selectedId}
                  hoverable
                  variant="compact"
                  onClick={() => onSelect(c.id)}
                  icon={
                    <Avatar size={38} initials={initials(c.name)} className="px-monogram"
                      style={{ background: monogramFill(c.name), fontSize: 13 }} />
                  }
                  rightContent={c.starred ? <Star size={14} fill="var(--mochi-selected)" color="var(--mochi-selected)" style={{ flexShrink: 0 }} /> : null}
                />
              ))}
            </div>
          ))}
        </List>
      </div>

      {contacts.length > 5 && (
        <IndexBar
          aria-label={t('Directory index')}
          role="group"
          items={ALPHABET.map((value) => ({
            value, disabled: !activeLetters.has(value),
            label: value === '#' ? t('Jump to other') : t('Jump to {letter}', { letter: value }),
          }))}
          onSelect={scrollToLetter}
        />
      )}
    </div>
  );
}

registerIsland(
  adaptIsland({
    name: 'Contacts.Directory',
    component: DirectoryView,
    published: { items: [], selectedId: null },
    events: { onSelectContact: '' },
    hostStyle: { height: '100%' },
    props: (node) => ({
      contacts: node.get('items') as Contact[],
      selectedId: node.get('selectedId') as string | null,
      onSelect: (id: string) => node.bubble('onSelectContact', { id }),
    }),
  })
);
