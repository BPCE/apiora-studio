// @ts-check
import eslint from '@eslint/js';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['eslint.config.mjs'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest,
      },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    plugins: {
      'simple-import-sort': simpleImportSort,
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': [
        'error',
        {
          fixStyle: 'separate-type-imports',
          prefer: 'type-imports',
        },
      ],
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      'simple-import-sort/imports': [
        'error',
        {
          groups: [
            ['^node:'],
            [
              '^(?!(?:@app|@common|@infrastructure|@modules)(?:/|$))@?\\w(?!.*\\u0000$)',
            ],
            [
              '^(?!(?:@app|@common|@infrastructure|@modules)(?:/|\\u0000$|$))@?\\w.*\\u0000$',
            ],
            ['^(?!.*\\u0000$)@(app|common|infrastructure|modules)(/.*)?$'],
            [
              '^(?!.*\\u0000$)\\.\\.(?!/?$)',
              '^(?!.*\\u0000$)\\./(?=.*/)(?!/?$)',
              '^(?!.*\\u0000$)\\.(?!/?$)',
              '^(?!.*\\u0000$)\\./?$',
            ],
            [
              '^@(app|common|infrastructure|modules)(/.*)?\\u0000$',
              '^\\..*\\u0000$',
            ],
          ],
        },
      ],
      'simple-import-sort/exports': 'error',
      'max-lines': [
        'error',
        {
          max: 800,
          skipBlankLines: true,
          skipComments: true,
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          message:
            'Use a separate import type declaration so type imports stay in the last import group.',
          selector: 'ImportSpecifier[importKind="type"]',
        },
      ],
      "prettier/prettier": ["error", { endOfLine: "auto" }],
    },
  },
);
