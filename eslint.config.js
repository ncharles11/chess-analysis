// @ts-check
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

/**
 * Layer boundaries (architecture.md §4). These rules are LOAD-BEARING:
 * the domain must stay pure so the classification / accuracy pipeline is
 * deterministic and unit-testable without a browser, a worker or React.
 */
const UI_AND_RUNTIME_LIBS = [
  'react',
  'react-dom',
  'react/*',
  'three',
  'three/*',
  '@react-three/*',
  'zustand',
  'zustand/*',
  'recharts',
  'react-chessboard',
  'stockfish',
];
const layer = (name) => [`@/${name}`, `@/${name}/**`, `**/${name}/**`];

const domainRestrictions = {
  patterns: [
    {
      group: [
        ...layer('application'),
        ...layer('infrastructure'),
        ...layer('features'),
        ...layer('state'),
        ...layer('di'),
        ...layer('shared'),
        ...layer('app'),
      ],
      message: 'domain/ is the innermost layer: it may only import domain/ code and chess.js.',
    },
    {
      group: UI_AND_RUNTIME_LIBS,
      message: 'domain/ must not depend on UI, 3D, state or engine runtimes.',
    },
  ],
};

const applicationRestrictions = {
  patterns: [
    {
      group: [
        ...layer('infrastructure'),
        ...layer('features'),
        ...layer('state'),
        ...layer('di'),
        ...layer('app'),
      ],
      message:
        'application/ depends on domain/ and its own ports only. Adapters are injected via di/.',
    },
    { group: UI_AND_RUNTIME_LIBS, message: 'application/ use cases are framework-free.' },
  ],
};

const infrastructureRestrictions = {
  patterns: [
    {
      group: [...layer('features'), ...layer('state'), ...layer('di'), ...layer('app')],
      message: 'infrastructure/ implements application ports; it must not reach into UI or state.',
    },
  ],
};

const featuresRestrictions = {
  patterns: [
    {
      group: [...layer('infrastructure')],
      message:
        'features/ get adapters through useContainer() (di/), never by importing infrastructure/ directly.',
    },
  ],
};

/**
 * Backend layers (server/, architecture.md §15): same dependency rule as the frontend.
 * domain ← application ← infrastructure / http ← composition / main.
 */
const serverLayer = (name) => [`**/${name}/**`, `**/${name}.ts`];
const COMPOSITION_ROOT = ['**/composition.ts', '**/main.ts'];
const SERVER_RUNTIME_LIBS = ['fastify', '@fastify/*', 'kysely', 'kysely/*', 'pg', '@node-rs/*'];
const FRONTEND_CODE = {
  group: ['@/*', '@tests/*', '**/src/domain/**', '**/src/application/**'],
  message: 'server/ is a separate deployable: it must not import the frontend (src/).',
};

const serverDomainRestrictions = {
  patterns: [
    FRONTEND_CODE,
    {
      group: [
        ...serverLayer('application'),
        ...serverLayer('infrastructure'),
        ...serverLayer('http'),
        ...serverLayer('config'),
        ...COMPOSITION_ROOT,
      ],
      message: 'server/src/domain is the innermost layer.',
    },
    { group: [...SERVER_RUNTIME_LIBS, 'zod'], message: 'server domain types are framework-free.' },
  ],
};
const serverApplicationRestrictions = {
  patterns: [
    FRONTEND_CODE,
    {
      group: [...serverLayer('infrastructure'), ...serverLayer('http'), ...COMPOSITION_ROOT],
      message: 'Use cases depend on ports; adapters are wired in composition.ts.',
    },
    { group: SERVER_RUNTIME_LIBS, message: 'Use cases are framework- and database-free.' },
  ],
};
const serverInfrastructureRestrictions = {
  patterns: [
    FRONTEND_CODE,
    { group: serverLayer('http'), message: 'Adapters must not depend on the HTTP layer.' },
  ],
};
const serverRestrictions = { patterns: [FRONTEND_CODE] };

export default tseslint.config(
  {
    ignores: [
      'dist',
      'coverage',
      'public/engine',
      'node_modules',
      'server/dist',
      'server/node_modules',
      'server/coverage',
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.strictTypeChecked],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2023,
      globals: { ...globals.browser },
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['src/domain/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', domainRestrictions] },
  },
  {
    files: ['src/application/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', applicationRestrictions] },
  },
  {
    files: ['src/infrastructure/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', infrastructureRestrictions] },
  },
  {
    files: ['src/features/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', featuresRestrictions] },
  },
  {
    // The SPA must never reach into the backend package (and vice versa, below).
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/domain/**', 'src/application/**', 'src/infrastructure/**', 'src/features/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['**/server/**'], message: 'src/ must not import server/.' }] },
      ],
    },
  },
  {
    files: ['server/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      'no-restricted-imports': ['error', serverRestrictions],
      // Fastify's plugin/hook APIs are callback-and-promise hybrids; the floating-promise rule
      // still applies, but void-returning callbacks may be async.
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: false }],
    },
  },
  {
    files: ['server/src/domain/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', serverDomainRestrictions] },
  },
  {
    files: ['server/src/application/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', serverApplicationRestrictions] },
  },
  {
    files: ['server/src/infrastructure/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', serverInfrastructureRestrictions] },
  },
  {
    files: ['**/*.test.{ts,tsx}', 'tests/**/*.ts', 'server/test/**/*.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  {
    files: ['*.js', '*.mjs', 'scripts/**/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: { globals: { ...globals.node } },
  },
  { files: ['*.js', 'scripts/**/*.mjs'], ...tseslint.configs.disableTypeChecked },
);
