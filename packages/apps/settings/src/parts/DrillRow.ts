import { view } from '@pyxis/app-sdk/duyo';
import { accentOf, avatarStyle, initialOf } from '../usersModel';
import spec from './DrillRow.view.json';
import type { CodeBehind } from './DrillRow.view.gen';

/** Whose row it is, when it is a person's. */
export interface RowPerson {
  name: string;
  accent: string;
}

/** What a Repeater gives a row: the published properties it differs in. */
export interface DrillItem {
  key: string;
  label: string;
  caption: string;
  value?: string;
  person?: RowPerson;
  hooks?: Record<string, string>;
}

/**
 * A row that opens a pane beside its section: a name, a line under it, how it stands, a
 * chevron. `drill` is the pane's id (model.ts); `open` tints the row while that pane is there.
 */
export default view(spec, {
  create() {
    this.inherited();
    this.itemChanged();
    this.paint();
  },
  itemChanged() {
    const item = this.item as DrillItem | null;
    if (!item) return;
    this.setLabel(item.label);
    this.setCaption(item.caption);
    this.setValue(item.value ?? '');
    this.setPerson(item.person ?? null);
    this.setHooks(item.hooks ?? {});
  },
  labelChanged() {
    this.paint();
  },
  captionChanged() {
    this.paint();
  },
  valueChanged() {
    this.paint();
  },
  personChanged() {
    this.paint();
  },
  openChanged() {
    this.paint();
  },
  hooksChanged() {
    this.paint();
  },
  paint() {
    const { avatar, title, note, state } = this.$;
    const label = String(this.label);
    const caption = String(this.caption);
    const value = String(this.value);
    const person = this.person as RowPerson | null;
    title.setContent(label);
    note.setContent(caption);
    note.setShowing(caption !== '');
    state.setContent(value);
    state.setShowing(value !== '');
    avatar.setShowing(!!person);
    if (person) {
      avatar.setStyle(avatarStyle(accentOf(person.accent)));
      avatar.setInitials(initialOf(person.name));
    }
    this.addRemoveClass('on', !!this.open);
    this.setAttributes({
      ...(this.hooks as Record<string, string>),
      ...(this.drill ? { 'data-settings-open': this.drill } : {}),
      'aria-label': [label, caption, value].filter(Boolean).join(', '),
      'aria-expanded': this.open ? 'true' : 'false',
    });
  },
} satisfies CodeBehind);
