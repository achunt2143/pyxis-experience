import type { Component } from '@duyojs/duyo';
import { view } from '@pyxis/app-sdk/duyo';
import { formatLocalDate, parseLocalDate, t } from '@pyxis/app-sdk';
import spec from './TaskInspector.view.json';
import { subline, type Task } from './model';
import type { CodeBehind } from './TaskInspector.view.gen';
import './Choices';

/**
 * The open task, under its name. The app pushes `task` and `saveState`; edits go out as
 * onEditTask {patch}, plus onAskDelete (the app owns the dialog) and onRetrySave.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.$.title.setPrompt(t('Task name'));
    this.$.title.setLabel(t('Task name'));
    this.saveStateChanged();
    this.taskChanged();
  },

  retry() {
    this.doRetrySave();
    return true;
  },
  askDelete() {
    this.doAskDelete();
    return true;
  },
  doneToggled(_sender, event) {
    this.doEditTask({ patch: { done: !!event['value'] } });
    return true;
  },
  flipDone() {
    const task = this.task as Task | null;
    if (task) this.doEditTask({ patch: { done: !task.done } });
    return true;
  },
  // An emptied name is not saved: the task keeps the last name it had until a new one is typed.
  textInput(_sender, event) {
    const text = String(event['value'] ?? '');
    if (text.trim()) this.doEditTask({ patch: { text } });
    return true;
  },
  notesInput(_sender, event) {
    this.doEditTask({ patch: { notes: String(event['value'] ?? '') } });
    return true;
  },
  levelPicked(_sender, event) {
    this.doEditTask({ patch: { priority: event['value'] } });
    return true;
  },
  // The picker hands back local midnight; toISOString() would be the day before west of UTC.
  dueInput(_sender, event) {
    const day = formatLocalDate(event['value'] as Date);
    if (day) this.doEditTask({ patch: { dueDate: day } });
    return true;
  },
  clearDue() {
    this.doEditTask({ patch: { dueDate: undefined } });
    return true;
  },
  categoryInput(_sender, event) {
    this.doEditTask({ patch: { category: String(event['value']) } });
    return true;
  },

  taskChanged() {
    const task = this.task as Task | null;
    if (!task) return;
    const $ = this.$;
    if (this._lastId !== task.id) {
      this._lastId = task.id;
      const level = $.level as Component;
      level.set('value', task.priority || 'none');
      level.set('revision', Number(level.get('revision')) + 1);
      const host = document.querySelector(`[data-duyo-id="${$.scroll.id}"]`);
      if (host) host.scrollTop = 0;
    }
    $.done.setChecked(task.done);
    $.doneWord.setContent(task.done ? t('Completed') : t('Mark complete'));
    $.title.setText(task.text);
    $.title.setDone(task.done);
    $.about.setContent(subline(task));
    // A Date, not the string: the picker reads a 'YYYY-MM-DD' string as UTC midnight.
    $.due.setValue(parseLocalDate(task.dueDate || '') ?? '');
    $.clearDue.setShowing(!!task.dueDate);
    $.category.setValue(task.category || 'Inbox');
    $.notes.setValue(task.notes || '');
    const date = new Date(task.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    $.created.setContent(t('Created {date}', { date }));
  },
  saveStateChanged() {
    // Never "Saved" after a failed save: the line above says what happened, with a Retry.
    this.$.save.setState(this.saveState);
    this.$.alert.setFailed(this.saveState === 'error');
  },
} satisfies CodeBehind);
