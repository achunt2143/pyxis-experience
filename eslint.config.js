import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'
import words from './scripts/eslint-words.js'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
  },
  // Everything said to a person is in the word catalogue. Not the dev server's
  // stand-ins for the system, whose contents are made up.
  {
    files: ['src/**/*.{ts,tsx}', 'packages/*/src/**/*.{ts,tsx}', 'packages/apps/*/src/**/*.{ts,tsx}'],
    ignores: [
      '**/__tests__/**', 'src/test/**', '**/*.test.*', '**/*.gen.ts',
      '**/*Mock.ts', '**/mockShell.ts', 'packages/app-sdk/src/EchoClient.ts', 'packages/app-sdk/src/words.ts',
    ],
    plugins: { pyxis: { rules: { words } } },
    rules: { 'pyxis/words': 'error' },
  },
])
