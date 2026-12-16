'use strict';

const swcOptions = {
  jsc: {
    target: 'es2022',
    parser: { syntax: 'typescript', tsx: true },
    transform: { react: { runtime: 'automatic' } },
  },
  module: { type: 'commonjs' },
};

/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.{ts,tsx}'],
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],
  transform: {
    [String.raw`^.+\.[tj]sx?$`]: ['@swc/jest', swcOptions],
  },
  transformIgnorePatterns: [String.raw`/node_modules/(?!(\.pnpm)/)`],
  moduleNameMapper: {
    '/config/env$': '<rootDir>/test/env.mock.ts',
    [String.raw`\.(css)$`]: 'identity-obj-proxy',
    [String.raw`\.(png|jpe?g|webp|avif|svg)(\?.*)?$`]: '<rootDir>/test/file.mock.cjs',
    [String.raw`^(\.{1,2}/.*)\.js$`]: '$1',
  },
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.d.ts',
    '!src/**/*.test.{ts,tsx}',
    '!src/main.tsx',
    '!src/config/env.ts',
  ],
  coverageThreshold: {
    global: { statements: 80, branches: 80, functions: 80, lines: 80 },
  },
  coverageReporters: ['text-summary', 'lcov', 'json-summary'],
};
