// ESLint rule `pyxis/words`: a sentence a person reads must go through the
// word catalogue (packages/app-sdk/src/words.ts), or nobody can translate it.
//
// It reports text in JSX, text given to a property or attribute that shows it
// (packages/app-sdk/src/duyo/textKeys.json) or to its setter
// (`setContent('…')`), and any other literal that reads as a sentence. What is
// not for people (a font's name, a log line) says so:
//   // eslint-disable-next-line pyxis/words -- a font's name
import { readFileSync } from 'node:fs';

export const TEXT_KEYS = JSON.parse(
  readFileSync(new URL('../packages/app-sdk/src/duyo/textKeys.json', import.meta.url), 'utf8')
);
const KEYS = new Set([...TEXT_KEYS.properties, ...TEXT_KEYS.attributes]);
const SETTERS = new Set(
  [...TEXT_KEYS.properties, 'error', 'status', 'hint', 'note', 'text'].map((k) => `set${k[0].toUpperCase()}${k.slice(1)}`)
);
const WORDS = new Set(['t', 'tn', 'tx']);
const hasWord = (s) => /\p{L}{2,}/u.test(s.replace(/&\w+;/g, ''));
/** "Could not save.", "Shut Down": a capital, then a space and more words. */
const isSentence = (s) => /^\p{Lu}[\p{L}’']*[,:]?\s+\S*\p{L}/u.test(s.trim());

const textOf = (node) =>
  node.type === 'Literal' && typeof node.value === 'string'
    ? node.value
    : node.type === 'TemplateLiteral'
      ? node.quasis.map((q) => q.value.cooked).join('{}')
      : null;

export default {
  meta: {
    type: 'problem',
    fixable: 'code',
    schema: [],
    messages: {
      plural: 'Other languages have other plurals: tn(count, { one, other }) from @pyxis/app-sdk.',
      literal: 'Put this in the word catalogue: t({{text}}) from @pyxis/app-sdk.',
    },
  },
  create(context) {
    const seen = new Set();
    const code = context.sourceCode;
    const quote = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r/g, '\\r').replace(/\n/g, '\\n')}'`;
    const nameOf = (node) =>
      ({
        Identifier: () => node.name,
        MemberExpression: () => (node.computed ? null : node.property.name),
        CallExpression: () => nameOf(node.callee),
        ChainExpression: () => nameOf(node.expression),
        TSNonNullExpression: () => nameOf(node.expression),
      })[node.type]?.() ?? null;
    /** The call that says it, or null when a person has to decide (a plural, glued pieces). */
    const call = (node) => {
      if (node.parent.type === 'BinaryExpression') return null;
      if (node.type === 'Literal') return `t(${quote(node.value)})`;
      if (node.type !== 'TemplateLiteral') return null;
      const params = new Map();
      let sentence = node.quasis[0].value.cooked;
      for (const [i, expression] of node.expressions.entries()) {
        const name = nameOf(expression);
        const value = code.getText(expression);
        if (!name || (params.has(name) && params.get(name) !== value) || /[?`]/.test(value.replaceAll('?.', ''))) return null;
        params.set(name, value);
        sentence += `{${name}}${node.quasis[i + 1].value.cooked}`;
      }
      const given = [...params].map(([k, v]) => (k === v ? k : `${k}: ${v}`)).join(', ');
      return `t(${quote(sentence)}${given ? `, { ${given} }` : ''})`;
    };
    const fixed = (node) => {
      if (node.type !== 'JSXText') {
        const said = call(node);
        return said && (node.parent.type === 'JSXAttribute' ? `{${said}}` : said);
      }
      const beside = node.parent.children.some((c) => c !== node && (c.type !== 'JSXText' || hasWord(c.value)));
      if (beside && !/^\s*\n[^]*\n\s*$/.test(node.value)) return null;
      if (node.parent.children.some((c) => c.type === 'JSXExpressionContainer' && c.expression.type !== 'JSXEmptyExpression'))
        return null;
      const [, before, text, after] = /^(\s*)([^]*?)(\s*)$/.exec(node.value);
      return `${before}{t(${quote(text.replace(/\s*\n\s*/g, ' '))})}${after}`;
    };
    const report = (node, text) => {
      if (seen.has(node)) return;
      seen.add(node);
      const said = fixed(node);
      context.report({
        node,
        messageId: 'literal',
        data: { text: JSON.stringify(text.trim().slice(0, 60)) },
        fix: said ? (fixer) => fixer.replaceText(node, said) : null,
      });
    };
    /** The literals an expression can come to: through `? :`, `||`, `??`, `as`. */
    const shown = (node) => {
      if (!node) return;
      const text = textOf(node);
      if (text !== null) {
        if (hasWord(text.replaceAll('{}', ''))) report(node, text);
      } else if (node.type === 'ConditionalExpression') [node.consequent, node.alternate].forEach(shown);
      else if (node.type === 'LogicalExpression') [node.left, node.right].forEach(shown);
      else if (node.type === 'BinaryExpression' && node.operator === '+') [node.left, node.right].forEach(shown);
      else if (node.type === 'TSAsExpression' || node.type === 'JSXExpressionContainer') shown(node.expression);
    };
    const callee = (node) => (node.callee.type === 'MemberExpression' ? node.callee.property.name : node.callee.name);
    /** Not said to anybody: a thrown error, a log line, a type, an import, a comparison. */
    const unsaid = (node) => {
      for (let n = node, p = node.parent; p; n = p, p = p.parent) {
        if (p.type === 'CallExpression') {
          if (p.arguments.includes(n) && WORDS.has(callee(p))) return true;
          const on = p.callee.type === 'MemberExpression' && p.callee.object.name;
          if (on === 'console' || callee(p) === 'dump') return true;
        }
        if (p.type === 'NewExpression' && /Error$/.test(p.callee.name ?? '')) return true;
        if (/^(Import|Export(All|Named)|TS(Literal|Enum))/.test(p.type) && p.source === n) return true;
        if (p.type === 'TSLiteralType' || p.type === 'ImportDeclaration') return true;
        if (p.type === 'BinaryExpression' && /^[!=]==?$/.test(p.operator)) return true;
        if (p.type === 'Property' && p.key === n && !p.computed) return true;
        if (/Statement$|Declaration$|Function/.test(p.type)) return false;
      }
      return false;
    };
    return {
      JSXText(node) {
        if (hasWord(node.value)) report(node, node.value);
      },
      JSXExpressionContainer(node) {
        if (node.parent.type === 'JSXElement' || node.parent.type === 'JSXFragment') shown(node.expression);
      },
      JSXAttribute(node) {
        if (KEYS.has(node.name.name)) shown(node.value);
      },
      Property(node) {
        if (KEYS.has(node.key.name ?? node.key.value)) shown(node.value);
      },
      CallExpression(node) {
        if (SETTERS.has(callee(node))) shown(node.arguments[0]);
      },
      ConditionalExpression(node) {
        const { test, consequent, alternate } = node;
        const byOne = test.type === 'BinaryExpression' && /^[!=]==$/.test(test.operator) && test.right.value === 1;
        const either = [consequent, alternate].map(textOf);
        if (byOne && either.every((s) => s !== null) && either.some((s) => /\p{L}/u.test(s)))
          context.report({ node, messageId: 'plural' });
      },
      'Literal, TemplateLiteral'(node) {
        const text = textOf(node);
        if (text !== null && isSentence(text) && !unsaid(node)) report(node, text);
      },
    };
  },
};
