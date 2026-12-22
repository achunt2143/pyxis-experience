import { adapt, type PackEntry } from '@duyojs/duyo/react';
import { createElement, type ComponentType, type HTMLAttributes } from 'react';

import { inPieces } from '../../words';

interface SentenceProps extends HTMLAttributes<HTMLParagraphElement> {
  sentence: string;
  names: Record<string, unknown>;
}

function Sentence({ sentence, names, ...rest }: SentenceProps) {
  const strong = Object.fromEntries(Object.entries(names).map(([key, name]) => [key, createElement('strong', null, String(name))]));
  return createElement('p', rest, ...inPieces(sentence, strong));
}

/**
 * `{ kind: 'pyxis.Sentence', sentence: '{name} will be deleted for good.', names: { name } }`:
 * a paragraph with its names in bold. One whole sentence, so a translator can
 * put the name where the language wants it; two controls side by side can't.
 */
export const sentenceEntry: PackEntry = adapt({
  name: 'pyxis.Sentence',
  kind: 'pyxis.Control',
  component: Sentence as unknown as ComponentType,
  host: 'props',
  published: { sentence: '', names: {} },
  props: (node) => ({ sentence: node.get('sentence'), names: node.get('names') ?? {} }),
});
