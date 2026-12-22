import { view } from '@pyxis/app-sdk/duyo';
import { type Component } from '@duyojs/duyo';
import spec from './Field.view.json';
import type { CodeBehind } from './Field.view.gen';

/**
 * A labelled text field. The app pushes `text`; typing raises onText {field, value}. `field`
 * names it for the app and for the suite (`data-setup-field` on the input itself).
 */
export default view(spec, {
  create() {
    this.inherited();
    this.paint();
  },
  typed(_sender: Component, event) {
    this.doText({ field: this.field, value: String(event['value'] ?? '') });
    return true;
  },
  labelChanged() {
    this.paint();
  },
  textChanged() {
    this.paint();
  },
  promptChanged() {
    this.paint();
  },
  inputTypeChanged() {
    this.paint();
  },
  hintChanged() {
    this.paint();
  },
  invalidChanged() {
    this.paint();
  },
  fieldChanged() {
    this.paint();
  },
  paint() {
    const { caption, input, message } = this.$;
    caption.setContent(this.label);
    input.setPlaceholder(this.prompt);
    input.setType(this.inputType);
    if (input.value !== this.text) input.setValue(this.text);
    input.addRemoveClass('invalid', this.invalid);
    input.setAttributes({ 'data-setup-field': this.field, 'aria-label': this.label, 'aria-invalid': this.invalid });
    message.setContent(this.hint);
    message.setStyle(`font-size:0.78rem;overflow-wrap:anywhere;color:var(${this.invalid ? '--mochi-error' : '--mochi-text-muted'})`);
    message.setShowing(this.hint !== '');
  },
} satisfies CodeBehind);
