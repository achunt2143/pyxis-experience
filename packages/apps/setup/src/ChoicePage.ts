import { view, type Component } from '@duyojs/duyo';
import spec from './ChoicePage.view.json';
import type { ChoiceItem } from './ChoiceRow';
import type { CodeBehind } from './ChoicePage.view.gen';
import './ChoiceRow';

export interface ChoiceInfo {
  title: string;
  lead: string;
  items: ChoiceItem[];
  selectedId: string;
  /** Show a search field above the list (time zones). */
  searchable?: boolean;
  searchValue?: string;
  searchPlaceholder?: string;
  loading?: boolean;
  error?: string;
  /** Said when `items` is empty and nothing is loading. */
  emptyText?: string;
  /** Show the keyboard test field below the list. */
  test?: boolean;
  /** The `data-*` name each row carries its id in. */
  rowAttr?: string;
}

/**
 * A pick-one page: Language, Keyboard, Disk and Time zone are this kind with different
 * `info`. The app pushes `info`; the page raises onPick {id}, onSearch {value} and onRetry.
 * The id of the row is also on the row, under `rowAttr` (`data-setup-disk` on the Disk page).
 */
export default view(spec, {
  create() {
    this.inherited();
    this.infoChanged();
  },

  typed(_sender: Component, event) {
    this.doSearch({ value: String(event['value'] ?? '') });
    return true;
  },
  retryTap() {
    this.doRetry();
    return true;
  },
  pickRow(sender: Component) {
    this.doPick({ id: (sender['item'] as ChoiceItem).id });
    return true;
  },
  setupRow(_sender, event) {
    const info = this.info as Partial<ChoiceInfo>;
    const row = event['component'];
    row.setSelected(event['item'].id === info.selectedId);
    row.setAttrName(info.rowAttr ?? 'data-setup-choice');
    return true;
  },

  infoChanged() {
    const info = this.info as Partial<ChoiceInfo>;
    const items = info.items ?? [];
    const $ = this.$;
    $.heading.setContent(info.title ?? '');
    $.lead.setContent(info.lead ?? '');
    $.search.setShowing(Boolean(info.searchable));
    $.search.setPlaceholder(info.searchPlaceholder ?? 'Search');
    if ($.search.value !== (info.searchValue ?? '')) $.search.setValue(info.searchValue ?? '');
    const error = info.error ?? '';
    $.errorRow.setShowing(error !== '');
    $.errorRow.setAttributes(error !== '' ? { role: 'alert', 'data-setup-error': true } : {});
    $.errorText.setContent(error);
    $.loading.setShowing(Boolean(info.loading));
    $.list.setShowing(items.length > 0);
    $.rows.setItems(items);
    $.rows.refresh(); // selection moves without the items changing
    const showEmpty = !info.loading && error === '' && items.length === 0;
    $.empty.setShowing(showEmpty);
    $.empty.setContent(info.emptyText ?? 'Nothing to choose from.');
    $.testBox.setShowing(Boolean(info.test));
  },
} satisfies CodeBehind);
