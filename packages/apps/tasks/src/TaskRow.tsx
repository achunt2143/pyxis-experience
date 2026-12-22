import { t } from '@pyxis/app-sdk';
import { adaptIsland } from '@pyxis/app-sdk/duyo';
import { Checkbox, Item, WordDivider } from 'remochi';
import { captionOf, isOverdue, priorityWord, taskTitle, type Task } from './model';
import { registerIsland } from './islands';

interface RowProps {
  task: Task | null;
  selected: boolean;
  /** The first done task: the rest of the stream is under a Label. */
  startsDone: boolean;
  smart: boolean;
  onSelect: (id: string) => void;
  onToggle: (id: string, checked: boolean) => void;
}

/** One task in the stream: a single adapted React row, so a long list costs one node per task. */
export function TaskRowView({ task, selected, startsDone, smart, onSelect, onToggle }: RowProps) {
  if (!task) return null;
  const title = taskTitle(task);
  const level = task.done ? '' : priorityWord(task.priority);
  return (
    <>
      {/* The row's own tap opens the task; its divider and Checkbox are not that. */}
      {startsDone && <div className="px-divider" onClick={(event) => event.stopPropagation()}><WordDivider content={t('Done')} /></div>}
      <div className={selected ? 'px-row tasks-row on' : 'px-row tasks-row'}>
        <div onClick={(event) => event.stopPropagation()}>
          <Checkbox
            aria-label={t('Mark done: {title}', { title })}
            checked={task.done}
            onChange={({ checked }) => onToggle(task.id, checked)}
          />
        </div>
        <Item
          variant="plain"
          hoverable={false}
          className="tasks-open"
          aria-current={selected}
          onClick={(event) => {
            event.stopPropagation();
            onSelect(task.id);
          }}
        >
          <span className="px-row-text">
            <span className={task.done ? 'px-row-title px-two-lines tasks-done' : 'px-row-title px-two-lines'}>{title}</span>
            <span className={isOverdue(task) ? 'px-row-caption tasks-overdue' : 'px-row-caption'}>{captionOf(task, smart)}</span>
          </span>
          {level && <span className="px-row-state">{level}</span>}
        </Item>
      </div>
    </>
  );
}

registerIsland(
  adaptIsland({
    name: 'Tasks.Row',
    component: TaskRowView,
    kind: 'pyxis.Row',
    published: { selected: false, startsDone: false, smart: false },
    events: { onToggle: '' },
    props: (node) => ({
      task: node.get('item') as Task | null,
      selected: node.get('selected') === true,
      startsDone: node.get('startsDone') === true,
      smart: node.get('smart') === true,
      onSelect: () => node.bubble('ontap', { type: 'tap' }),
      onToggle: (id: string, checked: boolean) => node.bubble('onToggle', { id, checked }),
    }),
  })
);
