import { t } from '@pyxis/app-sdk';
import { view } from '@pyxis/app-sdk/duyo';
import spec from './Fact.view.json';
import type { CodeBehind } from './Fact.view.gen';

/** One thing known about a contact, and what can be done with it. */
export interface Fact {
  id: 'email' | 'phone' | 'address' | 'birthday' | 'notes';
  label: string;
  value: string;
  /** What opens it: Email, Call. */
  open?: string;
  /** The Copy button's own name: "Copy Email". */
  copy?: string;
}

/** Raises onAct {id, action}: `open` or `copy`. */
export default view(spec, {
  create() {
    this.inherited();
    this.itemChanged();
  },
  itemChanged() {
    const fact = this.item as Fact | null;
    if (!fact) return;
    const { label, value, openButton, copyButton } = this.$;
    label.setContent(fact.label);
    value.setContent(fact.value);
    openButton.setShowing(!!fact.open);
    openButton.setContent(fact.open ?? '');
    copyButton.setShowing(!!fact.copy);
    copyButton.setContent(t('Copy'));
    copyButton.set('attributes', { 'aria-label': fact.copy ?? '' });
  },
  openIt() {
    this.doAct({ id: (this.item as Fact).id, action: 'open' });
    return true;
  },
  copyIt() {
    this.doAct({ id: (this.item as Fact).id, action: 'copy' });
    return true;
  },
} satisfies CodeBehind);
