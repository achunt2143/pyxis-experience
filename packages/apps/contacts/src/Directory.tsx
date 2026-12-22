import { t } from '@pyxis/app-sdk';
import { initials, monogramFill } from '@pyxis/app-sdk/marks';
import { useLayoutEffect, useRef } from 'react';
import { adaptIsland } from '@pyxis/app-sdk/duyo';
import { Avatar, IndexBar, Item } from 'remochi';
import { ALPHABET, captionOf, contactName, groupByLetter, type Contact } from './model';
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
  const activeLetters = new Set(groups.map((g) => g.letter));
  // Looked up inside this island only: a second Contacts window has the same section ids.
  const scrollRef = useRef<HTMLDivElement>(null);
  // Adding or renaming a contact can move it into a different letter group.
  const selectedIndex = contacts.findIndex(c => c.id === selectedId);
  const selectedLetter = contacts[selectedIndex]?.name?.trim().charAt(0).toUpperCase();
  useLayoutEffect(() => {
    if (selectedIndex < 0) return;
    const list = scrollRef.current;
    const row = list?.querySelector('.px-row.on');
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
    <div className="contacts-directory">
      <div ref={scrollRef} className="contacts-scroll">
        {groups.map(({ letter, contacts: group }) => (
          <div key={letter} id={`letter-group-${letter}`} data-letter={letter}>
            <div className="contacts-letter">{letter}</div>
            {group.map((c) => (
              <Item
                key={c.id}
                variant="plain"
                className={c.id === selectedId ? 'px-row on' : 'px-row'}
                aria-current={c.id === selectedId}
                onClick={() => onSelect(c.id)}
              >
                <Avatar size="md" initials={initials(c.name)} className="px-monogram" style={{ background: monogramFill(c.name) }} />
                <span className="px-row-text">
                  <span className="px-row-title">{contactName(c)}</span>
                  <span className="px-row-caption">{captionOf(c)}</span>
                </span>
                {c.starred && (
                  <svg className="contacts-star" width="14" height="14" viewBox="0 0 24 24" role="img" aria-label={t('Starred')}>
                    <path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21 7 14.2l-5-4.9 6.9-1z" />
                  </svg>
                )}
              </Item>
            ))}
          </div>
        ))}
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
