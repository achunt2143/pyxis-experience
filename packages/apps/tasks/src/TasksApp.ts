import type { Component, ComponentEvent } from '@duyojs/duyo';
import { loadAppData, saveAppData, t, tn } from '@pyxis/app-sdk';
import { nameWindow, onDestroy, view } from '@pyxis/app-sdk/duyo';
import { columnWidth, isNarrow, placePane, type Place, type SaveState } from '@pyxis/app-sdk/duyo/panes';
import spec from './TasksApp.view.json';
import {
  ALL_LISTS,
  AUTOSAVE_MS,
  CUSTOM_LISTS,
  SMART_LISTS,
  STORE,
  categoryForList,
  countTasks,
  getTodayString,
  newTaskId,
  nextOpen,
  searchTasks,
  streamSummary,
  taskTitle,
  visibleTasks,
  type ListId,
  type SortOption,
  type Task,
  type TasksDoc,
} from './model';
import type { CodeBehind } from './TasksApp.view.gen';
import './TaskStream';
import './TaskInspector';
import './tasks.css';

/** The stack's panes, in order (the lists are 0). The task is there while one is open. */
const STREAM = 1;
const TASK = 2;
/** Under this width the open task needs the room the next one would wait in. */
const NEXT_FROM = 1200;

/** A dialog or open menu has the keyboard: the app's shortcuts stand aside. */
function hasOpenModalOrPopup(): boolean {
  return Boolean(
    document.querySelector(
      '.mochi-dialog-overlay.open, [role="dialog"][aria-modal="true"]:not(.mochi-dialog):not([aria-hidden="true"]), .mochi-dropdown-trigger[aria-expanded="true"]'
    )
  );
}

/**
 * Tasks on Remochi's time line: the lists, the tasks in one, the open task in front, and the
 * next open one waiting at the right edge. This kind owns the data, the selection and the
 * persistence; the panes are views of it. A change goes: handler -> `mutate` -> `sync`.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.setAttributes({ 'data-window-id': this.windowId });
    this._saveTimer = null as ReturnType<typeof setTimeout> | null;
    this._saveSeq = 0;
    this._dirty = false;
    this._countsKey = '';
    this._nextId = null as string | null;

    // Save what is pending when the page goes (a closing window) or the app is destroyed.
    const flush = () => {
      if (this._saveTimer) {
        clearTimeout(this._saveTimer);
        this._saveTimer = null;
      }
      if (!this._dirty) return;
      this._dirty = false;
      void this.persist(++(this._saveSeq as number));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!this.destroyed) this.handleKeyDown(e);
    };
    const fitColumns = () => {
      this.$.stack.setPeek(columnWidth(window.innerWidth));
      this.syncNext();
    };
    fitColumns();
    window.addEventListener('resize', fitColumns);
    window.addEventListener('beforeunload', flush);
    window.addEventListener('pagehide', flush);
    document.addEventListener('keydown', onKeyDown);
    onDestroy(this, () => {
      window.removeEventListener('resize', fitColumns);
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('keydown', onKeyDown);
      flush();
    });

    void loadAppData<TasksDoc>(STORE, { tasks: [] }).then((doc) => {
      if (this.destroyed) return;
      this.setTasks(doc.tasks);
      this.setLoaded(true);
      this.sync();
    });
    this.sync();
  },

  /**
   * Ctrl+N: the quick-add field. Ctrl+F: the search. Escape: clears the search, else closes
   * the task. Typing in a field or a dialog's keys are never taken.
   */
  handleKeyDown(e: KeyboardEvent) {
    const target = e.target as HTMLElement | null;
    if (
      this.$.deleteDialog.getOpen() ||
      this.$.clearDialog.getOpen() ||
      hasOpenModalOrPopup() ||
      target?.closest?.('.mochi-dialog-overlay, .mochi-contextual-popup')
    ) {
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && !e.altKey && (key === 'n' || key === 'f')) {
      e.preventDefault();
      if (isNarrow(this.$.stack)) this.showStream();
      if (key === 'n') this.$.stream.focusDraft();
      else this.$.stream.focusSearch();
    } else if (!mod && !e.altKey && e.key === 'Escape') {
      if (this.search !== '') {
        e.preventDefault();
        this.setSearch('');
        this.sync();
      } else if (this.selectedId && !target?.closest?.('input, textarea')) {
        e.preventDefault();
        this.open(null);
      }
    }
  },

  // Handlers for the panes' events.
  searchEdited(_sender, event) {
    this.setSearch(String(event['value'] ?? ''));
    this.sync();
    return true;
  },
  /** The stack moved. Behind the stream, the open task waits at the right edge. */
  panelMoved(_sender, event) {
    if ((event['index'] as number) < TASK) this.showStream(event['index'] as number);
    this.pushSaveStatus();
    this.syncNext();
    return true;
  },
  /** A sliver at the right edge was opened: the open task's, or the next one's. */
  comeForward(_sender, event) {
    const next = event['upcoming'] === 'nextPanel' ? (this._nextId as string | null) : null;
    this.$.nextPanel.setShowing(false);
    this.open(next ?? this.selectedId);
    return true;
  },
  showStream(index = STREAM) {
    placePane(this.$.stack, this.$.inspectorPanel, TASK, this.selectedTask() ? 'waiting' : 'gone');
    this.$.stack.setActiveIndex(index);
  },
  pickList(sender: Component) {
    this.setSelectedList((sender['item'] as Place).id as ListId);
    // The open task stays beside the stream; one pane at a time shows what was picked.
    if (!this.selectedTask() || isNarrow(this.$.stack)) this.showStream();
    this.sync();
    return true;
  },
  setupPlace(_sender, event) {
    event['component'].setCurrent(event['item'].id === this.selectedList);
    return true;
  },
  sortPicked(_sender, event) {
    this.setSortBy(event['value'] as SortOption);
    this.sync();
    return true;
  },
  selectTask(_sender, event) {
    this.open(event['id']);
    return true;
  },
  toggleTask(_sender, event) {
    const { id, checked } = event as { id: string; checked: boolean };
    this.mutate((prev: Task[]) => prev.map((t) => (t.id === id ? { ...t, done: checked } : t)));
    this.sync();
    return true;
  },
  addTask(_sender, event) {
    const list = this.selectedList as ListId;
    const today = getTodayString();
    const task: Task = {
      id: newTaskId(),
      text: event['text'],
      done: false,
      priority: event['priority'],
      dueDate: event['dueDate'] || (list === 'today' ? today : undefined),
      category: categoryForList(list),
      createdAt: Date.now(),
    };
    // A search the new task doesn't match would hide it the moment it is made.
    if (searchTasks([task], this.search as string).length === 0) this.setSearch('');
    this.mutate((prev: Task[]) => [task, ...prev]);
    if (isNarrow(this.$.stack)) {
      // One pane at a time: stay in the stream so the next task can be typed straight away.
      this.sync();
      return true;
    }
    this.open(task.id); // beside the stream
    return true;
  },
  editTask(_sender: Component, event: ComponentEvent) {
    const id = this.selectedId as string | null;
    if (id === null) return true;
    const patch = event['patch'] as Partial<Task>;
    this.mutate((prev: Task[]) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    this.sync();
    return true;
  },
  askDelete() {
    const task = this.selectedTask() as Task | null;
    if (!task) return true;
    this.$.deleteDialog.setTitle(t('Delete “{name}”?', { name: taskTitle(task).slice(0, 60) }));
    this.$.deleteDialog.setOpen(true);
    return true;
  },
  deleteConfirmed() {
    const id = this.selectedId as string | null;
    if (!id) return true;
    this.mutate((prev: Task[]) => prev.filter((t) => t.id !== id));
    this.open(null);
    return true;
  },
  askClear() {
    this.$.clearDialog.setTitle(tn(countTasks(this.tasks, getTodayString()).done, {
      one: 'Clear {count} completed task?',
      other: 'Clear {count} completed tasks?',
    }));
    this.$.clearDialog.setOpen(true);
    return true;
  },
  clearConfirmed() {
    const selected = this.selectedTask() as Task | null;
    this.mutate((prev: Task[]) => prev.filter((t) => !t.done));
    if (selected?.done) this.open(null);
    else this.sync();
    return true;
  },

  /** Puts a task in front, or nothing: then the stream is. */
  open(id: string | null) {
    this.setSelectedId(id);
    placePane(this.$.stack, this.$.inspectorPanel, TASK, id === null ? 'gone' : 'front');
    this.sync();
  },

  selectedTask() {
    return (this.tasks as Task[]).find((t) => t.id === this.selectedId) ?? null;
  },

  retrySave() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    this._dirty = true;
    this.setSaveStatus('saving');
    void this.persist(++(this._saveSeq as number));
    return true;
  },

  /** Writes the tasks; only the newest save says how it went. */
  async persist(seq: number) {
    let ok = false;
    try {
      ok = await saveAppData(STORE, { tasks: this.tasks } satisfies TasksDoc);
    } catch {
      ok = false;
    }
    if (this.destroyed || seq !== this._saveSeq) return;
    this._dirty = !ok;
    this.setSaveStatus(ok ? 'saved' : 'error');
  },

  /** Replaces the tasks (never edits in place) and schedules the save. */
  mutate(change: (prev: Task[]) => Task[]) {
    const next = change(this.tasks as Task[]);
    this.setTasks(next);
    const seq = ++(this._saveSeq as number);
    this._dirty = true;
    this.setSaveStatus('saving');
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      void this.persist(seq);
    }, AUTOSAVE_MS);
  },

  /** One pane says a save failed: the one in front. */
  pushSaveStatus() {
    const { stream, inspector, stack } = this.$;
    const failed = this.saveStatus === 'error';
    const editing = stack.getActiveIndex() === TASK;
    inspector.setSaveState((failed && !editing ? 'unsaved' : this.saveStatus) as SaveState);
    stream.setFailed(failed && !editing);
  },

  visible(): Task[] {
    return searchTasks(visibleTasks(this.tasks, this.selectedList, this.sortBy, getTodayString()), this.search as string);
  },

  /** While a task is in front, the next open one in the stream waits at the right edge. */
  syncNext() {
    const { stack, nextPanel } = this.$;
    if (stack.getActiveIndex() !== TASK) return;
    const next = window.innerWidth < NEXT_FROM ? null : nextOpen(this.visible(), this.selectedId);
    this._nextId = next?.task.id ?? null;
    if (next) {
      nextPanel.setSequence({ index: next.at, label: t('Next') });
      nextPanel.setPeekLabel(t('the next open task, {name}', { name: taskTitle(next.task) }));
    }
    stack.setUpcoming(next ? 'nextPanel' : '');
  },

  /** Pushes what the panes show. Setting a value a pane already has changes nothing. */
  sync() {
    this.pushSaveStatus();
    const $ = this.$;
    const tasks = this.tasks as Task[];
    const list = this.selectedList as ListId;
    const counts = countTasks(tasks, getTodayString());
    const visible = this.visible();
    const label = ALL_LISTS.find((l) => l.id === list)?.label ?? '';

    const countsKey = JSON.stringify(counts);
    if (countsKey !== this._countsKey) {
      this._countsKey = countsKey;
      const place = (l: { id: ListId; label: string }): Place => ({
        ...l,
        count: counts[l.id],
        ...(l.id === 'today' && counts.today ? { badge: t('{count} due today', { count: counts.today }) } : {}),
      });
      $.views.setItems(SMART_LISTS.map(place));
      $.lists.setItems(CUSTOM_LISTS.map(place));
      $.total.setContent(new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }));
      $.progress.setShowing(counts.all > 0);
      $.progressText.setContent(t('{open} open · {done} done', { open: counts.all - counts.done, done: counts.done }));
      $.progressBar.setValue(counts.all ? Math.round((counts.done / counts.all) * 100) : 0);
    }
    if (this._placed !== list) {
      this._placed = list;
      $.views.refresh();
      $.lists.refresh();
      $.streamHeader.setContent(label);
    }
    $.streamSub.setContent(this.loaded ? streamSummary(visible, list, this.search) : '');
    $.stream.setSmart(SMART_LISTS.some((l) => l.id === list));
    $.stream.setHasTasks(tasks.length > 0);
    $.stream.setDoneCount(counts.done);
    $.stream.setSortBy(this.sortBy);
    $.stream.setLoaded(this.loaded);
    $.stream.setSearch(this.search);
    $.stream.setItems(visible);
    $.stream.setSelectedId(this.selectedId);

    const open = this.selectedTask() as Task | null;
    $.inspector.setTask(open);
    if (open) {
      $.inspectorPanel.setPeekLabel(taskTitle(open));
    }
    this.syncNext();
    nameWindow(label);
  },

  saveStatusChanged() {
    this.pushSaveStatus();
  },
} satisfies CodeBehind);
