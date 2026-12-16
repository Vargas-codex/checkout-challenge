'use strict';

const swcOptions = {
  jsc: {
    target: 'es2022',
    parser: { syntax: 'typescript', decorators: true },
    // Deliberately false: the esbuild Lambda bundle emits no decorator metadata,
    // so Jest must behave the same and a missing @Inject fails here, not in AWS.
    transform: { legacyDecorator: true, decoratorMetadata: false },
  },
  module: { type: 'commonjs' },
};

/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  transform: {
    [String.raw`^.+\.ts$`]: ['@swc/jest', swcOptions],
    [String.raw`^.+\.m?js$`]: ['@swc/jest', { module: { type: 'commonjs' } }],
  },
  // Nest 12 packages are ESM-only: transform them to CJS instead of using experimental VM modules.
  transformIgnorePatterns: [
    String.raw`/node_modules/(?!(\.pnpm|@nestjs|load-esm|@standard-schema)/)`,
  ],
  moduleNameMapper: { [String.raw`^(\.{1,2}/.*)\.js$`]: '$1' },
  setupFiles: ['reflect-metadata'],
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts', '!src/**/*.test.ts', '!src/main.ts'],
  coverageThreshold: {
    global: { statements: 80, branches: 80, functions: 80, lines: 80 },
  },
  coverageReporters: ['text-summary', 'lcov', 'json-summary'],
};
