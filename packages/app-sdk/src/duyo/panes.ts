// The parts every app on Remochi's time line has: a row for a place, the search
// field, and the state of saving. `import '@pyxis/app-sdk/duyo/panes'` declares them.
import type { Component, ComponentEvent, ViewComponent, Instance } from '@duyojs/duyo';
import { t } from '../words';
import { focusPanelInput } from './panelFocus';
import { view } from './view';
import '../panes.css';
import type { PyxisControl, PyxisRow } from './kinds/types';

/** What the first pane lists: somewhere to look, and how much is there. */
export interface Place {
  id: string;
  label: string;
  count: number;
  /** The count asks for attention, so it is a Badge; this is what it says. */
  badge?: string;
}

/** `unsaved` is a draft with nothing in it yet: there is no word for it. */
export type SaveState = 'saved' | 'saving' | 'error' | 'unsaved';

type PlaceNames = { title: Instance<'pyxis.Control'>; count: Instance<'pyxis.Control'>; badge: Instance<'remochi.Badge'> };
view(
  {
    name: 'pyxis.PlaceRow',
    kind: 'remochi.Item',
    variant: 'plain',
    interactive: true,
    classes: 'px-row',
    published: { item: null, index: 0, current: false },
    components: [
      { name: 'title', kind: 'pyxis.Control', tag: 'span', classes: 'px-row-text px-row-title' },
      { name: 'badge', kind: 'remochi.Badge', showing: false },
      { name: 'count', kind: 'pyxis.Control', tag: 'span', classes: 'px-row-count' },
    ],
  },
  {
    create(this: ViewComponent<PlaceNames>) {
      this.inherited();
      this['itemChanged']();
      this['currentChanged']();
    },
    itemChanged(this: ViewComponent<PlaceNames>) {
      const place = this['item'] as Place | null;
      if (!place) return;
      const { title, count, badge } = this.$;
      title.setContent(place.label);
      count.setContent(String(place.count));
      badge.setContent(String(place.count));
      count.setShowing(!place.badge);
      badge.setShowing(!!place.badge);
      this['paint']();
    },
    currentChanged(this: ViewComponent<PlaceNames>) {
      this.addRemoveClass('on', !!this['current']);
      this['paint']();
    },
    paint(this: ViewComponent<PlaceNames>) {
      const place = this['item'] as Place | null;
      if (!place) return;
      this['setAttributes']({
        'data-place': place.id,
        'aria-current': this['current'] ? 'true' : 'false',
        'aria-label': `${place.label}, ${place.badge ?? place.count}`,
      });
    },
  }
);

type TitleNames = { mirror: Instance<'pyxis.Control'>; field: Instance<'remochi.TextArea'> };
/** From this many letters on, a title takes the smaller size. */
const LONG_TITLE = 32;
/**
 * The open item's name, where a Header would be: typed straight into, and as many lines as
 * it needs. A copy of the text gives the field its height, so nothing moves on focus.
 */
view(
  {
    name: 'pyxis.Title',
    kind: 'pyxis.Control',
    classes: 'px-title',
    published: { text: '', prompt: '', label: '', done: false },
    events: { onRename: '' },
    components: [
      { name: 'mirror', kind: 'pyxis.Control', classes: 'px-title-text', attributes: { 'aria-hidden': 'true' } },
      { name: 'field', kind: 'remochi.TextArea', rows: 1, minHeight: 0, oninput: 'typed', onchange: 'left' },
    ],
  },
  {
    create(this: ViewComponent<TitleNames>) {
      this.inherited();
      this['labelChanged']();
      this['promptChanged']();
      this['doneChanged']();
      this['textChanged']();
    },
    labelChanged(this: ViewComponent<TitleNames>) {
      this.$.field.set('attributes', { 'aria-label': this['label'] });
    },
    promptChanged(this: ViewComponent<TitleNames>) {
      this.$.field.setPlaceholder(String(this['prompt']));
      this['draw'](this.$.field.getValue());
    },
    doneChanged(this: ViewComponent<TitleNames>) {
      this.addRemoveClass('done', !!this['done']);
    },
    textChanged(this: ViewComponent<TitleNames>) {
      const text = String(this['text']);
      if (this.$.field.getValue() !== text) this.$.field.setValue(text);
      this['draw'](text);
    },
    draw(this: ViewComponent<TitleNames>, text: string) {
      const shown = text || String(this['prompt']);
      this.$.mirror.setContent(shown);
      this.addRemoveClass('long', shown.length >= LONG_TITLE);
    },
    /** A name is one paragraph: Enter finishes it, and a pasted line break is a space. */
    typed(this: ViewComponent<TitleNames>, _sender: Component, event: ComponentEvent) {
      const raw = String(event['value'] ?? '');
      const entered = raw.replace('\n', '') === String(this['text']);
      const value = entered ? String(this['text']) : raw.replace(/\s*\n\s*/g, ' ');
      if (value !== raw) this.$.field.setValue(value);
      if (entered && raw !== value) document.querySelector<HTMLElement>(`[data-duyo-id="${this.id}"] textarea`)?.blur();
      else {
        this['draw'](value);
        this['doRename']({ value });
      }
      return true;
    },
    /** A name the app did not take, such as an emptied one, goes back to what it was. */
    left(this: ViewComponent<TitleNames>) {
      this['textChanged']();
      return true;
    },
    focusField(this: ViewComponent<TitleNames>, select = false) {
      focusPanelInput(this.$.field, select);
    },
  }
);

type SearchNames = { field: Instance<'remochi.Input'>; clear: Instance<'pyxis.Control'> };
view(
  {
    name: 'pyxis.SearchField',
    kind: 'pyxis.Control',
    classes: 'px-search',
    published: { query: '', prompt: '' },
    events: { onSearch: '' },
    components: [
      { name: 'field', kind: 'remochi.Input', width: '100%', oninput: 'typed' },
      { name: 'clear', kind: 'pyxis.Control', tag: 'button', type: 'button', classes: 'px-search-clear', content: '×', showing: false, ontap: 'cleared' },
    ],
  },
  {
    create(this: ViewComponent<SearchNames>) {
      this.inherited();
      this.$.clear.setAttributes({ 'aria-label': t('Clear Search') });
      this['promptChanged']();
      this['queryChanged']();
    },
    promptChanged(this: ViewComponent<SearchNames>) {
      const prompt = String(this['prompt']);
      this.$.field.setPlaceholder(prompt);
      this.$.field.set('attributes', { 'aria-label': prompt });
    },
    queryChanged(this: ViewComponent<SearchNames>) {
      const query = String(this['query']);
      if (this.$.field.getValue() !== query) this.$.field.setValue(query);
      this.$.clear.setShowing(query !== '');
    },
    typed(this: ViewComponent<SearchNames>, _sender: Component, event: ComponentEvent) {
      this['doSearch']({ value: String(event['value'] ?? '') });
      return true;
    },
    cleared(this: ViewComponent<SearchNames>) {
      this['doSearch']({ value: '' });
      focusPanelInput(this.$.field);
      return true;
    },
    focusField(this: ViewComponent<SearchNames>) {
      focusPanelInput(this.$.field, true);
    },
  }
);

type SaveNames = { spinner: Instance<'remochi.Spinner'>; words: Instance<'pyxis.Control'> };
view(
  {
    name: 'pyxis.SaveState',
    kind: 'pyxis.Control',
    tag: 'span',
    classes: 'px-save',
    attributes: { role: 'status' },
    /** `note` is said in place of the state: "Copied". */
    published: { state: 'saved', note: '' },
    components: [
      { name: 'spinner', kind: 'remochi.Spinner', styleType: 'light', size: 'normal', classes: 'px-save-spinner', showing: false },
      { name: 'words', kind: 'pyxis.Control', tag: 'span' },
    ],
  },
  {
    create(this: ViewComponent<SaveNames>) {
      this.inherited();
      this['draw']();
    },
    stateChanged(this: ViewComponent<SaveNames>) {
      this['draw']();
    },
    noteChanged(this: ViewComponent<SaveNames>) {
      this['draw']();
    },
    draw(this: ViewComponent<SaveNames>) {
      const state = this['state'] as SaveState;
      const note = String(this['note'] ?? '');
      this.$.spinner.setShowing(state === 'saving' && !note);
      this.$.words.setContent(note || (state === 'saving' ? t('Saving…') : state === 'saved' ? t('Saved') : ''));
    },
  }
);

type AlertNames = { retry: Instance<'remochi.Button'>; what: Instance<'pyxis.Control'>; title: Instance<'pyxis.Control'>; detail: Instance<'pyxis.Control'> };
view(
  {
    name: 'pyxis.SaveAlert',
    kind: 'pyxis.Control',
    classes: 'px-save-alert',
    showing: false,
    events: { onRetry: '' },
    components: [
      {
        kind: 'pyxis.Control',
        components: [
          { name: 'title', kind: 'pyxis.Control', tag: 'strong' },
          { name: 'detail', kind: 'pyxis.Control', tag: 'span' },
        ],
      },
      { name: 'retry', kind: 'remochi.Button', ontap: 'tapped' },
    ],
  },
  {
    create(this: ViewComponent<AlertNames>) {
      this.inherited();
      this.$.title.setContent(t('Not saved'));
      this.$.detail.setContent(t('Pyxis storage didn’t take your last change. It’s still here.'));
      this.$.retry.setContent(t('Retry'));
    },
    /** The role comes with the line, so it is announced when it appears. */
    setFailed(this: ViewComponent<AlertNames>, failed: boolean) {
      this['setAttributes'](failed ? { role: 'alert' } : {});
      this.setShowing(failed);
    },
    tapped(this: ViewComponent<AlertNames>) {
      this['doRetry']();
      return true;
    },
  }
);

/** One row of an ActionMenu. */
export interface MenuAction {
  action: string;
  label: string;
  type?: 'warning';
}

view(
  {
    name: 'pyxis.MenuRow',
    kind: 'remochi.Item',
    variant: 'plain',
    interactive: true,
    classes: 'px-menu-row',
    attributes: { role: 'menuitem' },
    published: { item: null, index: 0 },
  },
  {
    create(this: ViewComponent) {
      this.inherited();
      this['itemChanged']();
    },
    itemChanged(this: ViewComponent) {
      const item = this['item'] as MenuAction | null;
      if (!item) return;
      this.setContent(item.label);
      this.addRemoveClass('warning', item.type === 'warning');
    },
  }
);

type MenuNames = { list: Instance<'pyxis.Repeater'> };
view(
  {
    name: 'pyxis.ActionMenu',
    kind: 'remochi.PopupPanel',
    classes: 'px-menu',
    published: { items: [] },
    events: { onPick: '' },
    components: [
      { name: 'list', kind: 'pyxis.Repeater', itemKind: 'pyxis.MenuRow', keyField: 'action', attributes: { role: 'menu' }, itemProps: { ontap: 'picked' } },
    ],
  },
  {
    create(this: ViewComponent<MenuNames>) {
      this.inherited();
      this['itemsChanged']();
    },
    itemsChanged(this: ViewComponent<MenuNames>) {
      this.$.list.setItems((this['items'] as MenuAction[]).map((item) => ({ ...item })));
    },
    /** A tick later: the popup closes on any click outside it, the opening one included. */
    show(this: ViewComponent<MenuNames>) {
      setTimeout(() => {
        if (!this.destroyed) this['setOpen'](true);
      }, 0);
    },
    picked(this: ViewComponent<MenuNames>, sender: Component) {
      this['setOpen'](false);
      this['doPick']({ action: (sender['item'] as MenuAction).action });
      return true;
    },
  }
);

/** Whether `stack` is showing one pane at a time. */
export function isNarrow(stack: Component): boolean {
  return Boolean(document.querySelector(`[data-duyo-id="${stack.id}"] .repanel[data-narrow="true"]`)) || window.innerWidth <= 768;
}

/**
 * Where the open item's pane is: `front`, `waiting` as a sliver at the right edge of the
 * list, one tap away, or `gone` with nothing open. `index` is its place in the stack.
 */
export function placePane(
  stack: Instance<'remochi.RepanelStack'>,
  pane: Component,
  index: number,
  where: 'front' | 'waiting' | 'gone'
): void {
  pane.set('showing', where === 'front');
  stack.setUpcoming(where === 'waiting' ? (pane.name ?? '') : '');
  if (where === 'front') stack.setActiveIndex(index);
  else if (Number(stack.getActiveIndex() ?? 0) >= index) stack.setActiveIndex(index - 1);
}

/** Columns that leave the front pane room in a window of `width`. */
export function columnWidth(width: number): number {
  return Math.max(224, Math.min(320, Math.floor((width - 380) / 2)));
}

interface PlaceRow extends PyxisRow {
  current: boolean;
  setCurrent: (value: boolean) => void;
}
interface Title extends PyxisControl {
  text: string;
  setText: (value: string) => void;
  setPrompt: (value: string) => void;
  setLabel: (value: string) => void;
  setDone: (done: boolean) => void;
  focusField: (select?: boolean) => void;
}
interface SearchField extends PyxisControl {
  query: string;
  setQuery: (value: string) => void;
  prompt: string;
  setPrompt: (value: string) => void;
  focusField: () => void;
}
interface SaveStateKind extends PyxisControl {
  state: SaveState;
  setState: (value: SaveState) => void;
  note: string;
  setNote: (value: string) => void;
}
interface SaveAlert extends PyxisControl {
  setFailed: (failed: boolean) => void;
}

interface ActionMenu extends PyxisControl {
  open: boolean;
  setOpen: (open: boolean) => void;
  items: MenuAction[];
  setItems: (items: MenuAction[]) => void;
  anchor: string | undefined;
  show: () => void;
}

declare module '@duyojs/duyo' {
  interface KindTypes {
    'pyxis.PlaceRow': PlaceRow;
    'pyxis.Title': Title;
    'pyxis.SearchField': SearchField;
    'pyxis.SaveState': SaveStateKind;
    'pyxis.SaveAlert': SaveAlert;
    'pyxis.ActionMenu': ActionMenu;
  }
}
