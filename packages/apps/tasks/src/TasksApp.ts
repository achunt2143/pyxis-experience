import { type Component, type ComponentEvent } from '@duyojs/duyo';
import { loadAppData, saveAppData, t, tn, } from '@pyxis/app-sdk';
import { afterPanelExit, idlePanelPreparation, nameWindow, onDestroy, registerIcons, view } from '@pyxis/app-sdk/duyo';
import { AlertCircle, Check, CircleCheck } from 'lucide-react';
import spec from './TasksApp.view.json';
import {
  ALL_LISTS,
  AUTOSAVE_MS,
  SMART_LISTS,
  STORE,
  categoryForList,
  countTasks,
  getTodayString,
  newTaskId,
  searchTasks,
  taskTitle,
  visibleTasks,
  type ListId,
  type SortOption,
  type Task,
  type TasksDoc,
} from './model';
import type { CodeBehind } from './TasksApp.view.gen';
import './TaskLists';
import './TaskStream';
import './TaskInspector';
import './tasks.css';

// Every icon the Tasks specs name (the React rows import theirs directly).
registerIcons({ AlertCircle, Check, CircleCheck });

/** A dialog or open menu has the keyboard: the app's shortcuts stand aside. */
function hasOpenModalOrPopup(): boolean {
  return Boolean(
    document.querySelector(
      '.mochi-dialog-overlay.open, [role="dialog"][aria-modal="true"]:not(.mochi-dialog):not([aria-hidden="true"]), .mochi-dropdown-trigger[aria-expanded="true"]'
    )
  );
}

const INSPECTOR_PANEL = {
  kind: 'remochi.Repanel',
  look: 'default',
  classes: 'px-sheet',
  components: [
    {
      name: 'inspector',
      kind: 'Tasks.Inspector',
      onEditTask: 'editTask',
      onCloseInspector: 'closeInspector',
      onAskDelete: 'askDelete',
    },
  ],
};

/**
 * Tasks: a three-panel task manager (lists, task stream, inspector). This kind owns the
 * data, the selection and the persistence; the panels are views of it. The inspector
 * can prepare an empty panel at idle. Only selection fills it, and closing destroys it.
 * A change goes: handler -> `mutate` -> `sync`.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.setAttributes({ 'data-window-id': this.windowId });
    this._saveTimer = null as ReturnType<typeof setTimeout> | null;
    this._saveSeq = 0;
    this._dirty = false;
    this._countsKey = '';
    this._panel = null as Component | null;
    this._prepareInspector = idlePanelPreparation(this, () => this.ensureInspector());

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
    // In the three-column layout both parent panels use the same reveal.
    // Leave at least 280 px for the detail at the desktop breakpoint.
    const fitColumns = () => {
      const peek = Math.max(244, Math.min(320, Math.round(window.innerWidth * 0.268)));
      this.$.stack.setPeek(peek);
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

    this._prepareInspector();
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
   * the inspector. Typing in a field or a dialog's keys are never taken.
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
      if (this.$.stack.getActiveIndex() !== 1) this.$.stack.setActiveIndex(1);
      if (key === 'n') this.$.stream.focusDraft();
      else this.$.stream.focusSearch();
    } else if (!mod && !e.altKey && e.key === 'Escape') {
      if (this.search !== '') {
        e.preventDefault();
        this.setSearch('');
        this.sync();
      } else if (this.selectedId && !target?.closest?.('input, textarea')) {
        e.preventDefault();
        this.closeInspector();
      }
    }
  },

  /** One panel at a time (the stack's narrow layout). */
  isNarrow() {
    const host = document.querySelector(`[data-duyo-id="${this.$.stack.id}"]`);
    return Boolean(host?.querySelector('.repanel[data-narrow="true"]')) || window.innerWidth <= 768;
  },

  // Handlers for the panels' events.
  searchEdited(_sender, event) {
    this.setSearch(String(event['value'] ?? ''));
    this.sync();
    return true;
  },
  backToLists() {
    this.$.stack.setActiveIndex(0);
    return true;
  },
  listPicked(_sender, event) {
    this.setSelectedList(event['id'] as ListId);
    this.setSelectedId(null);
    this.$.stack.setActiveIndex(1);
    this.sync();
    return true;
  },
  sortPicked(_sender, event) {
    this.setSortBy(event['value'] as SortOption);
    this.sync();
    return true;
  },
  selectTask(_sender, event) {
    this.setSelectedId(event['id']);
    this.$.stack.setActiveIndex(2);
    this.sync();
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
    if (this.isNarrow()) {
      // One panel at a time: stay in the stream so the next task can be typed straight away.
      this.sync();
      return true;
    }
    this.setSelectedId(task.id);
    this.$.stack.setActiveIndex(2); // the new task opens in the inspector, beside the stream
    this.sync();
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
  closeInspector() {
    this.setSelectedId(null);
    this.$.stack.setActiveIndex(1);
    this.sync();
    return true;
  },
  /** The stack moved (a drag, or our own change coming back): leaving the inspector deselects. */
  stackMoved(_sender, event) {
    if (event['index'] === 2 && !this.selectedId) this.$.stack.setActiveIndex(1);
    if ((event['index'] as number) < 2 && this.selectedId) {
      this.setSelectedId(null);
      this.sync();
    }
    return true;
  },

  askDelete() {
    const task = this.selectedTask();
    this.$.deleteText.setNames({ name: task ? taskTitle(task) : t('Untitled task') });
    this.$.deleteDialog.setOpen(true);
    return true;
  },
  deleteConfirmed() {
    const id = this.selectedId as string | null;
    if (!id) return true;
    this.mutate((prev: Task[]) => prev.filter((t) => t.id !== id));
    this.setSelectedId(null);
    this.$.stack.setActiveIndex(1);
    this.sync();
    return true;
  },
  askClear() {
    this.$.clearText.setSentence(tn(countTasks(this.tasks, getTodayString()).done, {
      one: '{count} completed task will be deleted for good.',
      other: '{count} completed tasks will be deleted for good.',
    }));
    this.$.clearDialog.setOpen(true);
    return true;
  },
  clearConfirmed() {
    const selected = this.selectedTask() as Task | null;
    this.mutate((prev: Task[]) => prev.filter((t) => !t.done));
    if (selected?.done) {
      this.setSelectedId(null);
      this.$.stack.setActiveIndex(1);
    }
    this.sync();
    return true;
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

  ensureInspector() {
    if (!this._panel) this._panel = this.$.stack.createComponent(INSPECTOR_PANEL, { owner: this });
  },
  sync() {
    const { lists, stream } = this.$;
    const tasks = this.tasks as Task[];
    const today = getTodayString();
    const counts = countTasks(tasks, today);
    const visible = searchTasks(visibleTasks(tasks, this.selectedList, this.sortBy, today), this.search as string);
    const def = ALL_LISTS.find((l) => l.id === this.selectedList) ?? SMART_LISTS[0];
    const total = visible.length;
    const completed = visible.filter((t) => t.done).length;
    const progress = counts.all === 0 ? 0 : Math.round((counts.done / counts.all) * 100);

    const countsKey = JSON.stringify(counts);
    lists.update({
      ...(countsKey !== this._countsKey ? { counts } : {}),
      selectedList: this.selectedList,
      progress,
    });
    this._countsKey = countsKey;
    nameWindow(def.label);
    stream.update({
      items: visible,
      selectedId: this.selectedId,
      loaded: this.loaded,
      heading: def.label,
      listTotal: total,
      listCompleted: completed,
      doneCount: counts.done,
      sortBy: this.sortBy,
      search: this.search,
    });

    const task = this.selectedTask() as Task | null;
    if (task) this.ensureInspector();
    const inspector = (this.$ as Record<string, Component | undefined>)['inspector'];
    if (task && inspector) {
      inspector.set('saveStatus', this.saveStatus);
      inspector.set('task', task);
    } else if (this._panel && inspector?.get('task')) {
      const panel = this._panel as Component;
      afterPanelExit(panel, () => {
        if (this.selectedTask() || this._panel !== panel) return;
        this._panel = null;
        panel.destroy();
        this._prepareInspector();
      });
    }
  },

  saveStatusChanged() {
    const isError = this.saveStatus === 'error';
    this.$.saveErrorBanner.setAttributes(isError ? { role: 'alert' } : {});
    this.$.saveErrorBanner.setShowing(isError);
    const inspector = (this.$ as Record<string, Component | undefined>)['inspector'];
    if (inspector && !inspector.destroyed) inspector.set('saveStatus', this.saveStatus);
  },
} satisfies CodeBehind);
