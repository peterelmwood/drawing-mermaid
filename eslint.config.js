import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

// Globals that only exist in a browser. src/core must not use them (constitution,
// Principle VII: core logic is separable from the user interface).
const DOM_GLOBALS = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'sessionStorage',
  'location',
  'history',
  'HTMLElement',
  'Element',
  'Event',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'fetch',
  'alert',
  'confirm',
  'performance',
];

export default defineConfig(
  {
    ignores: [
      'dist/**',
      'build/**',
      'coverage/**',
      'reports/**',
      'node_modules/**',
      'playwright-report/**',
      'test-results/**',
      '.stryker-tmp/**',
      '.specify/**',
      '.claude/**',
      'specs/**',
      '**/*.min.js',
    ],
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ['eslint.config.js', 'stryker.config.mjs'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // Indexed access is checked (noUncheckedIndexedAccess), so an index that a loop bound
      // already proves valid needs an assertion. `!` is the narrowest one available: unlike
      // `as T` it cannot change the type.
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    // The core is pure logic: no UI imports, no browser globals, no timers of its own.
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/ui', '**/ui/**'], message: 'src/core must not import from src/ui.' },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        ...DOM_GLOBALS.map((name) => ({
          name,
          message: 'src/core must not use browser globals; inject what is needed.',
        })),
      ],
    },
  },
  {
    // The UI reaches the core only through each core module's public interface (index.ts).
    files: ['src/ui/**/*.ts', 'src/main.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: 'core/[^/]+/.+',
              message: "Import from the core module's index (for example '../core/model').",
            },
          ],
        },
      ],
    },
  },
  {
    files: ['eslint.config.js', 'stryker.config.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
