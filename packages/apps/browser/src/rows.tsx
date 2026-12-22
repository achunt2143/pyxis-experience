import { t } from '@pyxis/app-sdk';
import React from 'react';
import { monogramFill } from '@pyxis/app-sdk/marks';
import { Avatar, Button, Item } from 'remochi';
import { ArrowUpRight, Clock, Globe, Search, Star } from 'lucide-react';
import {
  extractDomain,
  formatRelativeTime,
  type Bookmark,
  type HistoryItem,
  type Suggestion,
} from './model';

/**
 * The rows of the Browser's lists, as React components.
 *
 * Bookmarks, history and the address bar's suggestions can grow, and a Duyo row is a tree
 * of nodes that the whole runtime re-renders on every change (about 10 nodes a row, so a
 * 50-entry history is ~500 nodes redrawn per keystroke in the address bar). Each of these
 * is therefore one adapted kind: one node, drawn by the JSX the React app had (hover
 * states moved to the css file). Each takes its `item` and raises `onOpenItem {url}` and,
 * where it has a delete, `onRemoveItem {id}`; `pack.ts` makes them kinds.
 */
interface RowProps<T> {
  item: T | null;
  onOpen: () => void;
  onRemove?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

const ellipsis: React.CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

/** The root element's identity (`data-duyo-*`), which `host: 'props'` hands the component. */
type Rest = Record<string, unknown>;

function SiteMark({ title, size }: { title: string; size: number }) {
  return <Avatar size={size} className="px-monogram" initials={Array.from(title.trim())[0]?.toUpperCase()}
    style={{ background: monogramFill(title) }} />;
}

export function SpeedDialTile({ item: bm, onOpen, className, style, ...rest }: RowProps<Bookmark> & Rest) {
  if (!bm) return null;
  const domain = extractDomain(bm.url);
  return (
    <Item variant="plain"
      {...rest}
      aria-label={t('Open {title} ({domain})', { title: bm.title, domain })}
      className={['br-tile', className].filter(Boolean).join(' ')}
      style={style}
      onClick={onOpen}
    >
      <SiteMark title={bm.title} size={60} />
      <div style={{ width: '100%', minWidth: 0 }}>
        <div style={{ font: '1rem/1.35 var(--px-font-accent)', color: 'var(--mochi-text)', ...ellipsis }}>{bm.title}</div>
        <div style={{ fontSize: '.84rem', color: 'var(--mochi-text-muted)', ...ellipsis }}>{domain}</div>
      </div>
    </Item>
  );
}

export function BookmarkRow({ item: bm, onOpen, onRemove, className, style, ...rest }: RowProps<Bookmark> & Rest) {
  if (!bm) return null;
  return (
    <Item {...rest} className={['br-row', className].filter(Boolean).join(' ')} style={style} hoverable>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px 12px', width: '100%', minWidth: 0, flexWrap: 'wrap' }}>
        <Item variant="plain"
          aria-label={t('Open bookmark {title}', { title: bm.title })}
          onClick={onOpen}
          style={{ display: 'flex', alignItems: 'center', gap: 12, flex: '1 1 180px', minWidth: 0, cursor: 'pointer' }}
        >
          <SiteMark title={bm.title} size={38} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ font: '1.05rem/1.35 var(--px-font-accent)', color: 'var(--mochi-text)', ...ellipsis }}>{bm.title}</div>
            <div style={{ fontSize: '.84rem', color: 'var(--mochi-text-muted)', ...ellipsis }}>{bm.url}</div>
          </div>
        </Item>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: 'auto', flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: '100%' }}>
          <Button type="normal" onClick={onOpen} aria-label={t('Open {title}', { title: bm.title })}>
            {t('Open')}
          </Button>
          <Button type="normal" onClick={onRemove} aria-label={t('Remove bookmark {title}', { title: bm.title })}>
            {t('Remove')}
          </Button>
        </div>
      </div>
    </Item>
  );
}

export function HistoryRow({ item: h, onOpen, onRemove, className, style, ...rest }: RowProps<HistoryItem> & Rest) {
  if (!h) return null;
  const label = h.title || extractDomain(h.url);
  return (
    <Item {...rest} className={['br-row', className].filter(Boolean).join(' ')} style={style} hoverable>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px 12px', width: '100%', minWidth: 0, flexWrap: 'wrap' }}>
        <Item variant="plain"
          aria-label={t('Open history entry {label}', { label })}
          onClick={onOpen}
          style={{ display: 'flex', alignItems: 'center', gap: 12, flex: '1 1 180px', minWidth: 0, cursor: 'pointer' }}
        >
          <Globe size={18} color="var(--mochi-text-muted)" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ font: '1.05rem/1.35 var(--px-font-accent)', color: 'var(--mochi-text)', ...ellipsis }}>
              {label}
            </div>
            <div style={{ fontSize: '.84rem', color: 'var(--mochi-text-muted)', ...ellipsis }}>{h.url}</div>
          </div>
        </Item>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginLeft: 'auto', flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: '100%' }}>
          <span style={{ fontSize: '.84rem', color: 'var(--mochi-text-muted)' }}>{formatRelativeTime(h.visitedAt)}</span>
          <Button type="normal" onClick={onOpen} aria-label={t('Open {label}', { label })}>
            {t('Open')}
          </Button>
          <Button type="normal" onClick={onRemove} aria-label={t('Remove {label} from history', { label })}>
            {t('Remove')}
          </Button>
        </div>
      </div>
    </Item>
  );
}

/** A line of the "Just Type" dropdown. */
export function SuggestionRow({ item: s, onOpen, className, style, ...rest }: RowProps<Suggestion> & Rest) {
  if (!s) return null;
  return (
    <Item variant="plain"
      {...rest}
      role="option"
      aria-label={s.title}
      className={['br-suggestion', className].filter(Boolean).join(' ')}
      style={style}
      onClick={onOpen}
    >
      {s.type === 'search' && <Search size={14} color="var(--mochi-primary)" />}
      {s.type === 'url' && <Globe size={14} color="var(--mochi-success)" />}
      {s.type === 'bookmark' && <Star size={14} fill="var(--mochi-selected)" color="var(--mochi-selected)" />}
      {s.type === 'history' && <Clock size={14} color="var(--mochi-text-muted)" />}

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '.96rem', color: 'var(--mochi-text)', ...ellipsis }}>{s.title}</div>
        {s.type !== 'search' && (
          <div style={{ fontSize: '.84rem', color: 'var(--mochi-text-muted)', ...ellipsis }}>{s.url}</div>
        )}
      </div>
      <ArrowUpRight size={13} color="var(--mochi-text-muted)" />
    </Item>
  );
}
