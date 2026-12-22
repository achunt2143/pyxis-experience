#!/usr/bin/env node
// Collect every sentence Pyxis says into words/en/<package>.json.
//
//   npm run words             write them
//   npm run words -- --check  fail if they are out of date (CI)
//
// A plain sentence maps to itself; a counted one to its forms. See
// packages/app-sdk/src/words.ts for how they are written and looked up.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { TEXT_KEYS } from './eslint-words.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'words/en');
const check = process.argv.includes('--check');
const PROPERTIES = new Set(TEXT_KEYS.properties);
const ATTRIBUTES = new Set(TEXT_KEYS.attributes);
const problems = [];

const packages = {
  bloom: 'src',
  sdk: 'packages/app-sdk/src',
  ...Object.fromEntries(readdirSync(join(root, 'packages/apps')).map((app) => [app, `packages/apps/${app}/src`])),
};

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '__tests__' || entry.name === 'test') continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (/\.view\.json$/.test(entry.name) || (/\.tsx?$/.test(entry.name) && !/\.(test|gen|d)\.tsx?$/.test(entry.name))) yield path;
  }
}

function fromView(value, add, keys = PROPERTIES) {
  if (Array.isArray(value)) value.forEach((item) => fromView(item, add));
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (typeof item !== 'string') fromView(item, add, key === 'attributes' ? ATTRIBUTES : PROPERTIES);
      else if (keys.has(key) && /\p{L}/u.test(item)) add(item, item);
    }
  }
}

function fromCode(path, add) {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const bad = (node, why) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart());
    problems.push(`${relative(root, path)}:${line + 1}: ${why}`);
  };
  /** The strings an argument can be; a choice between two literals is fine. */
  const literals = (node) => {
    if (ts.isStringLiteralLike(node)) return [node.text];
    if (ts.isConditionalExpression(node)) return [...literals(node.whenTrue), ...literals(node.whenFalse)];
    if (ts.isParenthesizedExpression(node)) return literals(node.expression);
    bad(node, 'the collector needs the sentence itself here, not a variable');
    return [];
  };
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.arguments.length) {
      const name = node.expression.text;
      if (name === 't' || name === 'tx') literals(node.arguments[0]).forEach((s) => add(s, s));
      if (name === 'tn') {
        const forms = {};
        for (const p of node.arguments[1]?.properties ?? []) forms[p.name.text] = literals(p.initializer)[0];
        if (forms.one && forms.other) add(forms.other, { one: forms.one, other: forms.other });
        else bad(node, 'tn needs { one, other }');
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

let stale = 0;
let total = 0;
const wanted = new Set();
for (const [name, dir] of Object.entries(packages)) {
  const words = new Map();
  for (const path of files(join(root, dir))) {
    const add = (key, word) => words.set(key, word);
    if (path.endsWith('.json')) fromView(JSON.parse(readFileSync(path, 'utf8')), add);
    else if (!path.endsWith('app-sdk/src/words.ts')) fromCode(path, add);
  }
  if (!words.size) continue;
  total += words.size;
  const sorted = Object.fromEntries([...words].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  const text = `${JSON.stringify(sorted, null, 2)}\n`;
  const file = join(out, `${name}.json`);
  wanted.add(`${name}.json`);
  if (existsSync(file) && readFileSync(file, 'utf8') === text) continue;
  stale += 1;
  if (check) problems.push(`words/en/${name}.json is out of date: run npm run words`);
  else {
    mkdirSync(out, { recursive: true });
    writeFileSync(file, text);
  }
}
for (const file of existsSync(out) ? readdirSync(out) : []) {
  if (wanted.has(file)) continue;
  if (check) problems.push(`words/en/${file} has no package`);
  else rmSync(join(out, file));
}
problems.forEach((p) => console.error(p));
console.log(`${total} sentences in ${wanted.size} packages${check ? '' : `, ${stale} files written`}`);
process.exit(problems.length ? 1 : 0);
