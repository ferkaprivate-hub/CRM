import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/**
 * Shared TypeScript rules for every workspace package.
 * Environment globals are added by the `react` / `node` configs.
 */
export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'coverage'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
    },
    rules: {
      // A leading underscore marks a binding that exists only to be discarded,
      // e.g. `const { id: _id, ...rest } = row` to strip server-managed columns.
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
    },
  }
);
