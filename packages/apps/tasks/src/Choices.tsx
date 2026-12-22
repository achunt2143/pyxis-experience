import { adaptIsland } from '@pyxis/app-sdk/duyo';
import type { Component } from '@duyojs/duyo';
import { ViewSelectButton } from 'remochi';
import { registerIsland } from './islands';

interface ChoicesProps {
  items: { content: string; value: string }[];
  value: string;
  revision: number;
  label: string;
  onPick: (value: string) => void;
}

/**
 * Remochi's ViewSelectButton as a labelled radiogroup. It reads which item is active only
 * when it is made, so `revision` makes a new one when the value changed from outside (another
 * task, a cleared draft). A pick keeps the one there is, and its bar slides.
 */
export function ChoicesView({ items, value, revision, label, onPick }: ChoicesProps) {
  return (
    <ViewSelectButton
      key={revision}
      role="radiogroup"
      aria-label={label}
      items={items.map((item) => ({ ...item, active: item.value === value }))}
      onSelect={(_item, index) => onPick(items[index]?.value ?? '')}
    />
  );
}

registerIsland(
  adaptIsland({
    name: 'Tasks.Choices',
    component: ChoicesView,
    published: { items: [], value: '', revision: 0, label: '' },
    events: { onPick: '' },
    props: (node) => ({
      items: node.get('items') as ChoicesProps['items'],
      value: String(node.get('value')),
      revision: Number(node.get('revision')),
      label: String(node.get('label')),
      onPick: (value: string) => {
        node.set('value', value);
        node.bubble('onPick', { value });
      },
    }),
  })
);

declare module '@duyojs/duyo' {
  interface KindTypes {
    'Tasks.Choices': Component & {
      /** Shows a value that was not picked here. */
      set: (name: string, value: unknown) => unknown;
    };
  }
}
