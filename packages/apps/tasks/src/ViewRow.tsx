import { adaptIsland } from '@pyxis/app-sdk/duyo';
import { Item } from 'remochi';
import { registerIsland } from './islands';

/** What the lists panel gives a row. */
export interface ViewItem {
  id: string;
  label: string;
  count: number;
  selected: boolean;
}

export function ViewRowView({ item, onSelect }: { item: ViewItem | null; onSelect: () => void }) {
  if (!item) return null;
  return (
    <Item
      title={item.label}
      rightContent={item.count ? <span className="tasks-list-count">{item.count}</span> : null}
      selected={item.selected}
      onClick={(event) => { event.stopPropagation(); onSelect(); }}
      hoverable
      variant="compact"
    />
  );
}

registerIsland(
  adaptIsland({
    name: 'Tasks.ViewRow',
    component: ViewRowView,
    kind: 'pyxis.Row',
    props: (node) => ({
      item: node.get('item') as ViewItem | null,
      onSelect: () => node.bubble('ontap', { type: 'tap' }),
    }),
  })
);
