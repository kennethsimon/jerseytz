import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactPlugin from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/dist/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
      '**/.dev-data/**',
      '**/.catalogue/**',
      '**/.preview/**',
      '**/next-env.d.ts',
      'packages/api-client/src/generated/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,mts,mjs,js}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      react: reactPlugin,
      'react-hooks': reactHooks,
      'jsx-a11y': jsxA11y,
      '@next/next': nextPlugin,
    },
    settings: {
      react: { version: 'detect' },
    },
    rules: {
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'prefer-const': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      'react/react-in-jsx-scope': 'off',
      'react/jsx-key': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'jsx-a11y/alt-text': 'error',
      'jsx-a11y/anchor-is-valid': 'warn',
      'jsx-a11y/aria-props': 'error',
      'jsx-a11y/aria-proptypes': 'error',
      'jsx-a11y/aria-unsupported-elements': 'error',
      'jsx-a11y/role-has-required-aria-props': 'error',
      'jsx-a11y/role-supports-aria-props': 'error',
      '@next/next/no-html-link-for-pages': 'off',
      '@next/next/no-sync-scripts': 'error',
    },
  },
  // Enforce storefront isolation: never import admin source or package
  {
    files: ['apps/storefront/**/*.{ts,tsx,mts,mjs}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@jerseytz/admin',
                '@jerseytz/admin/*',
                '**/apps/admin/**',
                '**/admin/lib/**',
              ],
              message:
                'Storefront must not import internal Admin modules. Use @jerseytz/contracts, @jerseytz/domain, or server-only @jerseytz/dev-persistence.',
            },
          ],
        },
      ],
    },
  },
  // Enforce storefront client bundle isolation: never import server-only dev-persistence
  {
    files: ['apps/storefront/components/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@jerseytz/dev-persistence',
                '@jerseytz/dev-persistence/*',
                '@jerseytz/admin',
                '@jerseytz/admin/*',
              ],
              message:
                'Storefront client components must only import @jerseytz/contracts or @jerseytz/domain.',
            },
          ],
        },
      ],
    },
  },
  // Enforce admin isolation: never import storefront source or package
  {
    files: ['apps/admin/**/*.{ts,tsx,mts,mjs}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@jerseytz/storefront',
                '@jerseytz/storefront/*',
                '**/apps/storefront/app/**',
                '**/apps/storefront/components/**',
                '**/apps/storefront/lib/**',
              ],
              message:
                'Admin must not import internal Storefront modules. Use @jerseytz/contracts or @jerseytz/domain.',
            },
          ],
        },
      ],
    },
  },
  // Enforce @jerseytz/contracts purity
  {
    files: ['packages/contracts/**/*.{ts,mts}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@jerseytz/*', 'react', 'react/*', 'next', 'next/*', 'node:fs', 'node:fs/*'],
              message: '@jerseytz/contracts must remain framework-free and dependency-free.',
            },
          ],
        },
      ],
    },
  },
  // Enforce @jerseytz/domain purity
  {
    files: ['packages/domain/**/*.{ts,mts}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@jerseytz/config',
                '@jerseytz/config/*',
                '@jerseytz/dev-persistence',
                '@jerseytz/dev-persistence/*',
                '@jerseytz/storefront',
                '@jerseytz/admin',
                'react',
                'react/*',
                'next',
                'next/*',
                'node:fs',
                'node:fs/*',
              ],
              message: '@jerseytz/domain may only depend on @jerseytz/contracts.',
            },
          ],
        },
      ],
    },
  },
  // Enforce @jerseytz/api backend isolation from Next.js apps and dev-persistence
  {
    files: ['apps/api/**/*.{ts,mts,mjs}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@jerseytz/storefront',
                '@jerseytz/storefront/*',
                '@jerseytz/admin',
                '@jerseytz/admin/*',
                '@jerseytz/dev-persistence',
                '@jerseytz/dev-persistence/*',
                'react',
                'react/*',
                'next',
                'next/*',
              ],
              message:
                '@jerseytz/api must not import Next.js applications, React, or local dev-persistence.',
            },
          ],
        },
      ],
    },
  },
  // Enforce @jerseytz/api-client transport purity
  {
    files: ['packages/api-client/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@jerseytz/storefront',
                '@jerseytz/admin',
                '@jerseytz/api',
                '@jerseytz/dev-persistence',
                '@nestjs/*',
                '@prisma/*',
                'node:fs',
                'node:fs/*',
              ],
              message: '@jerseytz/api-client must remain an HTTP contract client.',
            },
          ],
        },
      ],
    },
  },
);
