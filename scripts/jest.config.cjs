module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/__tests__/**/*.test.cjs'],
  coverageProvider: 'v8',
  collectCoverageFrom: ['<rootDir>/*.cjs', '!<rootDir>/jest.config.cjs'],
  coverageThreshold: {
    global: { statements: 80, branches: 80, functions: 80, lines: 80 },
  },
  coverageReporters: ['text-summary', 'lcov', 'json-summary'],
  coverageDirectory: '<rootDir>/../coverage/scripts',
};
