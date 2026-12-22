import { t } from '@pyxis/app-sdk';
import type { Component, ComponentEvent } from '@duyojs/duyo';
import { focusPanelInput, view } from '@pyxis/app-sdk/duyo';
import spec from './TaskStream.view.json';
import { getTodayString, getTomorrowString, type Priority, type Task } from './model';
import type { CodeBehind } from './TaskStream.view.gen';
import './Choices';
import './TaskRow';

/**
 * The stream pane under its Header: search, the tasks, and the line new ones are typed on.
 * It owns the draft (text, priority, due date). The rest comes in through its properties;
 * what the user did goes out.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.$.searchBar.setPrompt(t('Search tasks…'));
    this.itemsChanged();
    this.drawDraft();
  },

  // Events from inside, re-raised as the pane's own.
  pickTask(sender: Component) {
    this.doSelectTask({ id: (sender['item'] as Task).id });
    return true;
  },
  toggleRow(_sender: Component, event: ComponentEvent) {
    this.doToggleTask({ id: event['id'], checked: event['checked'] });
    return true;
  },
  clearDone() {
    this.doClearDone();
    return true;
  },
  retry() {
    this.doRetrySave();
    return true;
  },
  searchInput(_sender, event) {
    this.doSearchChange({ value: event['value'] });
    return true;
  },
  sortInput(_sender, event) {
    this.doSortChange({ value: String(event['value']) });
    return true;
  },
  focusDraft() {
    focusPanelInput(this.$.draft);
  },
  focusSearch() {
    this.$.searchBar.focusField();
  },
  setupRow(_sender, event) {
    const row = event['component'];
    const task = event['item'] as Task;
    row.setSelected(task.id === this.selectedId);
    row.setSmart(this.smart);
    row.setStartsDone(task.id === this._firstDone);
    return true;
  },

  // The draft.
  draftInput(_sender, event) {
    this.setDraftText(String(event['value'] ?? ''));
    this.drawDraft();
    return true;
  },
  duePicked(_sender, event) {
    const day = event['value'];
    this.setDraftDueDate(day === 'today' ? getTodayString() : day === 'tomorrow' ? getTomorrowString() : '');
    return true;
  },
  levelPicked(_sender, event) {
    this.setDraftPriority(event['value'] as Priority);
    return true;
  },
  /** The form's submit (Enter in the field, or the Add button). */
  submitDraft(_sender, event) {
    event['preventDefault']?.();
    const text = String(this.draftText).trim();
    if (!text) return true;
    this.doAddTask({ text, priority: this.draftPriority, dueDate: this.draftDueDate });
    this.setDraftText('');
    this.setDraftDueDate('');
    this.setDraftPriority('none');
    for (const choices of [this.$.draftDue, this.$.draftLevel] as Component[]) {
      choices.set('value', 'none');
      choices.set('revision', Number(choices.get('revision')) + 1);
    }
    this.drawDraft();
    // Quick add stays quick: the field keeps the keyboard for the next task.
    this.focusDraft();
    return true;
  },
  drawDraft() {
    const { draft, addButton, draftOptions } = this.$;
    const typed = String(this.draftText).trim() !== '';
    draft.setValue(this.draftText);
    addButton.setDisabled(!typed);
    draftOptions.setShowing(typed);
  },

  itemsChanged() {
    const { loading, empty, results, rows } = this.$;
    const items = this.items as Task[];
    this._firstDone = items[0]?.done ? null : items.find((task) => task.done)?.id;
    loading.setShowing(!this.loaded);
    empty.setShowing(this.loaded && items.length === 0);
    results.setShowing(this.loaded && items.length > 0);
    rows.setItems(items);
    rows.refresh();
    const searching = String(this.search).trim() !== '';
    this.$.emptyText.setContent(
      searching
        ? t('Search looks in task names and notes, in this view only.')
        : this.hasTasks
          ? t('Nothing left in this view.')
          : t('Type a task below and press Enter. It saves to Pyxis storage straight away.')
    );
    this.$.emptyHint.setContent(
      searching ? t('Escape clears the search.') : t('Ctrl+N puts the keyboard there from anywhere in Tasks.')
    );
    this.$.emptyHint.setShowing(searching || !this.hasTasks);
  },
  loadedChanged() {
    this.itemsChanged();
  },
  smartChanged() {
    this.$.rows.refresh();
  },
  selectedIdChanged() {
    this.$.rows.refresh();
  },
  searchChanged() {
    this.$.searchBar.setQuery(String(this.search ?? ''));
    this.itemsChanged();
  },
  sortByChanged() {
    this.$.sort.setValue(this.sortBy);
  },
  doneCountChanged() {
    this.$.clearButton.setShowing(Number(this.doneCount) > 0);
  },
  failedChanged() {
    this.$.alert.setFailed(!!this.failed);
  },
} satisfies CodeBehind);
