/**
 * Words: everything Pyxis says to a person goes through here.
 *
 * The English sentence is the key. It stays where it is used, so a view or a
 * component still reads as what it draws, and a missing translation shows
 * English, never a code:
 *
 *     t('Open {name}', { name })
 *     tn(count, { one: '{count} note', other: '{count} notes' })
 *     tx('{app} wants to install {package}', { app, package: <b>{name}</b> })
 *
 * A view file's text (`content`, `label`, `placeholder`, …) needs no call: the
 * SDK's `view()` looks it up (duyo/view.ts).
 *
 * `npm run words` collects every sentence into `words/en/`, which is what a
 * translator works from; CI fails when it is out of date. The ESLint rule in
 * `scripts/eslint-words.js` finds sentences that miss this file. Rules for
 * writing one:
 *
 * - The whole sentence, with `{names}` for what changes. Never glue pieces
 *   together: other languages put them in another order.
 * - `tn` for anything counted. English has two forms; Polish has four.
 * - The first argument is a literal, or the collector cannot see it.
 */

/** A translation: one sentence, or one per plural form. */
export type Word = string | Partial<Record<Intl.LDMLPluralRule, string>>;
export type Words = Readonly<Record<string, Word>>;
export type WordParams = Readonly<Record<string, string | number>>;

let language = 'en';
let words: Words | null = null;
let plurals = new Intl.PluralRules('en');

/**
 * Use `next` from now on. Call it before the app's own modules load: views are
 * looked up as they are declared. `null` is English.
 */
export function setWords(lang: string, next: Words | null): void {
  language = lang;
  words = next;
  plurals = new Intl.PluralRules(lang);
}

export function wordsLanguage(): string {
  return language;
}

/** The sentence in the current language, its `{names}` left in. */
export function lookUp(english: string): string {
  const word = words && Object.hasOwn(words, english) ? words[english] : undefined;
  return (typeof word === 'string' ? word : word?.other) || english;
}

const NAME = /\{(\w+)\}/g;

function fill(sentence: string, params?: WordParams): string {
  if (!params) return sentence;
  return sentence.replace(NAME, (whole, name: string) => (Object.hasOwn(params, name) ? String(params[name]) : whole));
}

export function t(english: string, params?: WordParams): string {
  return fill(lookUp(english), params);
}

/** By number. `{count}` is filled in, grouped as the language writes it. */
export function tn(count: number, forms: { one: string; other: string }, params?: WordParams): string {
  const form = plurals.select(count);
  const word = words && Object.hasOwn(words, forms.other) ? words[forms.other] : undefined;
  const sentence =
    (typeof word === 'object' ? word[form] || word.other : word) || (count === 1 ? forms.one : forms.other);
  return fill(sentence, { count: new Intl.NumberFormat(language).format(count), ...params });
}

/** As `t`, with nodes for names: the sentence in pieces, ready to be a React child. */
export function tx<T>(english: string, params: Readonly<Record<string, T>>): (string | T)[] {
  return inPieces(lookUp(english), params);
}

/** `sentence`, already looked up, cut at its `{names}`. */
export function inPieces<T>(sentence: string, params: Readonly<Record<string, T>>): (string | T)[] {
  return sentence
    .split(/(\{\w+\})/)
    .filter((piece) => piece !== '')
    .map((piece) => {
      const name = /^\{(\w+)\}$/.exec(piece)?.[1];
      return name !== undefined && Object.hasOwn(params, name) ? params[name] : piece;
    });
}

/** Why something failed, for the end of a sentence: `t('Could not open {name}: {reason}', …)`. */
export const errorReason = (err: unknown): string => (err instanceof Error ? err.message : String(err));
