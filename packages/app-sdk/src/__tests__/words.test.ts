import { afterEach, describe, expect, it } from 'vitest';
import { setWords, t, tn, tx } from '../words';
import { translateView } from '../duyo/view';

afterEach(() => setWords('en', null));

describe('words', () => {
  it('says the English sentence when there is nothing better', () => {
    expect(t('Open {name}', { name: 'Files' })).toBe('Open Files');
    setWords('pl', {});
    expect(t('Open {name}', { name: 'Files' })).toBe('Open Files');
    expect(t('constructor')).toBe('constructor');
  });

  it('leaves a name it was not given, and never fills one inside another', () => {
    expect(t('{a} and {b}', { a: '{b}' })).toBe('{b} and {b}');
  });

  it('translates, with the names in the order the language wants', () => {
    setWords('de', { 'Open {name}': '{name} öffnen' });
    expect(t('Open {name}', { name: 'Files' })).toBe('Files öffnen');
  });

  it('counts in English and in a language with more forms', () => {
    const notes = (n: number) => tn(n, { one: '{count} note', other: '{count} notes' });
    expect([0, 1, 2, 1200].map(notes)).toEqual(['0 notes', '1 note', '2 notes', '1,200 notes']);
    setWords('pl', { '{count} notes': { one: '{count} notatka', few: '{count} notatki', many: '{count} notatek', other: '{count} notatki' } });
    expect([1, 3, 5].map(notes)).toEqual(['1 notatka', '3 notatki', '5 notatek']);
  });

  it('gives a sentence in pieces, for a bold name', () => {
    const bold = { b: 'Weather' };
    expect(tx('{app} wants {name}.', { app: 'Installer', name: bold })).toEqual(['Installer', ' wants ', bold, '.']);
    setWords('xx', { '{app} wants {name}.': '{name}: {app}?' });
    expect(tx('{app} wants {name}.', { app: 'Installer', name: bold })).toEqual([bold, ': ', 'Installer', '?']);
  });

  it("translates a view's text and nothing else", () => {
    setWords('de', { Save: 'Sichern', name: 'FALSCH' });
    const spec = { name: 'name', content: 'Save', ontap: 'Save', components: [{ kind: 'x', label: 'Save', attributes: { 'aria-label': 'Save', role: 'Save' } }] };
    expect(translateView(spec)).toEqual({
      name: 'name', content: 'Sichern', ontap: 'Save',
      components: [{ kind: 'x', label: 'Sichern', attributes: { 'aria-label': 'Sichern', role: 'Save' } }],
    });
  });
});
