import ts from 'typescript';
import { expect, it } from 'vitest';

const views = import.meta.glob('../../../packages/apps/*/src/**/*.view.json', { eager: true, import: 'default' });
const controlTags = new Set(['button', 'input', 'select', 'textarea', 'progress', 'dialog']);
const controlRoles = new Set(['button', 'radio', 'checkbox', 'switch', 'slider']);
const controlClasses = /(?:^|\s)mochi-(?:item|dialog|button|wizard|radio|checkbox|slider|toggle|filter|avatar|breadcrumb|tool|tile)(?:-|\s|$)/;
const icons: string[] = [];
const imitations: string[] = [];
const labels: { file: string; label: string }[] = [];

function visit(node: unknown, file: string, parts?: string[]) {
  if (!node || typeof node !== 'object') return;
  const kind = 'kind' in node && node.kind;
  if (('tag' in node && controlTags.has(String(node.tag)))
    || ('classes' in node && controlClasses.test(String(node.classes)))) imitations.push(file);
  if ('attributes' in node && node.attributes && typeof node.attributes === 'object') {
    const attrs = node.attributes as Record<string, unknown>;
    if (controlRoles.has(String(attrs.role))
      || ['radio', 'checkbox', 'range'].includes(String(attrs.type))) imitations.push(file);
  }
  const content = kind === 'remochi.Button' ? [] : parts;
  if (content && kind === 'pyxis.Icon') icons.push(file);
  if (content && 'content' in node && typeof node.content === 'string') content.push(node.content);
  for (const child of Object.values(node)) visit(child, file, content);
  // Combine nested spans (e.g. Installed and its count). Runtime labels are set by the app.
  if (kind === 'remochi.Button' && content?.length) labels.push({ file, label: content.join(' ').trim() });
}

for (const [file, view] of Object.entries(views)) visit(view, file);

it('keeps app icons out of capped commands, including nested content', () => {
  expect(Object.keys(views).length).toBeGreaterThan(0);
  expect(icons).toEqual([]);
});

it('uses words for static commands without emoji or arrow prefixes', () => {
  expect(labels.length).toBeGreaterThan(0);
  const symbols = /\p{Extended_Pictographic}|^[←→★]/u;
  expect(labels.filter(({ label }) => !/\p{L}/u.test(label) || symbols.test(label))).toEqual([]);
});

it('uses Remochi controls in declarative app views', () => {
  expect(imitations).toEqual([]);
});

it('keeps hand-built controls out of Bloom, the SDK and React app views', () => {
  const sources = import.meta.glob<string>([
    '../../**/*.tsx', '../../../packages/app-sdk/src/**/*.tsx', '../../../packages/apps/*/src/**/*.tsx',
    '!**/__tests__/**', '!**/*.test.tsx',
  ], { query: '?raw', import: 'default', eager: true });
  expect(Object.keys(sources).length).toBeGreaterThan(0);
  const violations: string[] = [];
  for (const [file, source] of Object.entries(sources)) {
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
    function check(node: ts.Node) {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = node.tagName.getText(tree).replace(/^motion\./, '');
        const forged = /^[a-z]/.test(tag) && node.attributes.properties.some((attr) => {
          if (!ts.isJsxAttribute(attr) || !attr.initializer || !ts.isStringLiteral(attr.initializer)) return false;
          const name = attr.name.getText(tree);
          return (name === 'role' && controlRoles.has(attr.initializer.text))
            || (name === 'className' && controlClasses.test(attr.initializer.text));
        });
        if (controlTags.has(tag) || forged) {
          violations.push(`${file}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1} <${tag}>`);
        }
      }
      ts.forEachChild(node, check);
    }
    check(tree);
  }
  expect(violations).toEqual([]);
});
