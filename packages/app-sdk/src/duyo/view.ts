import { view as duyoView, type KindDefinition } from '@duyojs/duyo';
import { lookUp, wordsLanguage } from '../words';
import textKeys from './textKeys.json';

const TEXT = new Set(textKeys.properties);
const TEXT_ATTRIBUTES = new Set(textKeys.attributes);

/** `value` with the text a person reads looked up; everything else as it was. */
export function translateView<T>(value: T, keys: ReadonlySet<string> = TEXT): T {
  if (Array.isArray(value)) return value.map((item) => translateView(item)) as T;
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      if (typeof item === 'string') return [key, keys.has(key) ? lookUp(item) : item];
      return [key, translateView(item, key === 'attributes' ? TEXT_ATTRIBUTES : TEXT)];
    })
  ) as T;
}

/**
 * Duyo's `view()`, saying its text in the current language. Use this one in
 * every Pyxis app: which keys count as text is `textKeys.json`, shared with the
 * collector and the lint.
 */
export const view: typeof duyoView = (spec, codeBehind, options) =>
  duyoView(wordsLanguage() === 'en' ? spec : translateView<KindDefinition>(spec), codeBehind, options);
