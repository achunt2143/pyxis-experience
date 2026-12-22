import { t } from '@pyxis/app-sdk';
import { adaptIsland } from '@pyxis/app-sdk/duyo';
import { FileText } from 'lucide-react';
import { Checkbox, Item } from 'remochi';
import { PRIORITY_CONFIG, fmtDisplayDate, getTodayString, taskTitle, type Task } from './model';
import { registerIsland } from './islands';

interface RowProps {
  task: Task | null;
  selected: boolean;
  onSelect: (id: string) => void;
  onToggle: (id: string, checked: boolean) => void;
}

/** One task in the stream: a single adapted React row, so a long list costs one node per task. */
export function TaskRowView({ task, selected: isSelected, onSelect, onToggle }: RowProps) {
  if (!task) return null;
  const todayStr = getTodayString();
  const isOverdue = task.dueDate && task.dueDate < todayStr && !task.done;
  const isDueToday = task.dueDate && task.dueDate === todayStr && !task.done;
  const priority = task.priority && task.priority !== 'none' ? PRIORITY_CONFIG[task.priority] : null;
  return (
    <div
      className="tasks-row"
      data-selected={isSelected}
    >
      <div onClick={(e) => e.stopPropagation()}>
        <Checkbox aria-label={t('Complete {title}', { title: taskTitle(task) })} checked={task.done} onChange={({ checked }) => onToggle(task.id, checked)} />
      </div>

      <Item variant="plain" hoverable={false} className="tasks-open" selected={isSelected} onClick={(event) => { event.stopPropagation(); onSelect(task.id); }}>
        <span className={task.done ? 'tasks-row-text done' : 'tasks-row-text'}>
          {taskTitle(task)}
        </span>
        <span className="tasks-meta">
          {task.dueDate && (
            <span
              style={{
                color: isOverdue ? PRIORITY_CONFIG.high.color : 'inherit',
                fontWeight: isOverdue || isDueToday ? 600 : 400,
              }}
            >
              {isOverdue ? t('Overdue ({date})', { date: fmtDisplayDate(task.dueDate, todayStr) }) : fmtDisplayDate(task.dueDate, todayStr)}
            </span>
          )}
          {task.category && <span>{task.category}</span>}
          {priority && <span className="tasks-priority" style={{ color: priority.color }}>{priority.label}</span>}
          {task.notes && <FileText size={11} style={{ opacity: 0.6 }} />}
        </span>
      </Item>
    </div>
  );
}

registerIsland(
  adaptIsland({
    name: 'Tasks.Row',
    component: TaskRowView,
    kind: 'pyxis.Row',
    published: { selected: false },
    events: { onToggle: '' },
    props: (node) => ({
      task: node.get('item') as Task | null,
      selected: node.get('selected') === true,
      onSelect: () => node.bubble('ontap', { type: 'tap' }),
      onToggle: (id: string, checked: boolean) => node.bubble('onToggle', { id, checked }),
    }),
  })
);
