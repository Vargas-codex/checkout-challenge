'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  checkPackage,
  checkScriptsConfig,
  checkRepo,
  packageDirs,
  workspaceGlobs,
  main,
} = require('../check-coverage-thresholds.cjs');

const GOOD = { statements: 80, branches: 80, functions: 80, lines: 80 };

function cfg(over = {}) {
  return {
    collectCoverageFrom: ['src/**/*.ts'],
    coverageThreshold: { global: { ...GOOD } },
    ...over,
  };
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function addConfig(dir, config) {
  write(path.join(dir, 'jest.config.cjs'), `module.exports = ${JSON.stringify(config)};`);
}

function makePkg(
  root,
  name,
  { config = cfg(), testCov = 'jest --coverage --ci', group = 'apps' } = {},
) {
  const dir = path.join(root, group, name);
  write(path.join(dir, 'package.json'), JSON.stringify({ name, scripts: { 'test:cov': testCov } }));
  if (config) addConfig(dir, config);
  return dir;
}

function makeRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cov-'));
  write(
    path.join(root, 'package.json'),
    JSON.stringify({
      scripts: { 'test:scripts': 'jest -c scripts/jest.config.cjs --coverage --ci' },
    }),
  );
  addConfig(
    path.join(root, 'scripts'),
    cfg({ collectCoverageFrom: ['<rootDir>/*.cjs', '!<rootDir>/jest.config.cjs'] }),
  );
  return root;
}

describe('check-coverage-thresholds', () => {
  it('accepts an empty repo with a valid scripts config', () => {
    expect(checkRepo(makeRepo())).toEqual([]);
  });

  it('accepts a package at 80 on every metric', () => {
    const root = makeRepo();
    makePkg(root, 'api');
    makePkg(root, 'contracts', { group: 'packages' });
    expect(checkRepo(root)).toEqual([]);
  });

  it('fails when a metric is 79', () => {
    const root = makeRepo();
    const dir = makePkg(root, 'api', {
      config: cfg({ coverageThreshold: { global: { ...GOOD, branches: 79 } } }),
    });
    expect(checkPackage(dir).join('\n')).toMatch(/branches is 79/);
  });

  it('fails when a metric is missing', () => {
    const root = makeRepo();
    const rest = { ...GOOD };
    delete rest.lines;
    const dir = makePkg(root, 'api', { config: cfg({ coverageThreshold: { global: rest } }) });
    expect(checkPackage(dir).join('\n')).toMatch(/lines is missing/);
  });

  it('fails when coverageThreshold is absent', () => {
    const root = makeRepo();
    const dir = makePkg(root, 'api', { config: { collectCoverageFrom: ['src/**'] } });
    expect(checkPackage(dir).join('\n')).toMatch(/global is missing/);
  });

  it('fails when the package has no jest config', () => {
    const root = makeRepo();
    const dir = makePkg(root, 'api', { config: null });
    expect(checkPackage(dir).join('\n')).toMatch(/jest.config.cjs is missing/);
  });

  it('fails when a non-cjs jest config is present', () => {
    const root = makeRepo();
    const dir = makePkg(root, 'api');
    write(path.join(dir, 'jest.config.ts'), 'export default {};');
    expect(checkPackage(dir).join('\n')).toMatch(/must be jest.config.cjs/);
  });

  it('fails on a lowered path override', () => {
    const root = makeRepo();
    const dir = makePkg(root, 'api', {
      config: cfg({
        coverageThreshold: {
          global: { ...GOOD },
          './src/x.ts': { branches: 50 },
          './src/y.ts': 'x',
        },
      }),
    });
    expect(checkPackage(dir).join('\n')).toMatch(/override "\.\/src\/x\.ts" branches is 50/);
  });

  it('fails when collectCoverageFrom is missing', () => {
    const root = makeRepo();
    const dir = makePkg(root, 'api', { config: { coverageThreshold: { global: { ...GOOD } } } });
    expect(checkPackage(dir).join('\n')).toMatch(/collectCoverageFrom/);
  });

  it('fails when test:cov lacks --coverage', () => {
    const root = makeRepo();
    const dir = makePkg(root, 'api', { testCov: 'jest' });
    expect(checkPackage(dir).join('\n')).toMatch(/test:cov/);
  });

  it('fails when coveragePathIgnorePatterns ignores src', () => {
    const root = makeRepo();
    const dir = makePkg(root, 'api', { config: cfg({ coveragePathIgnorePatterns: ['/src/'] }) });
    expect(checkPackage(dir).join('\n')).toMatch(/must not ignore src/);
  });

  it('allows node_modules style ignore patterns', () => {
    const root = makeRepo();
    const dir = makePkg(root, 'api', {
      config: cfg({ coveragePathIgnorePatterns: ['/node_modules/'] }),
    });
    expect(checkPackage(dir)).toEqual([]);
  });

  it('skips directories without package.json', () => {
    const root = makeRepo();
    fs.mkdirSync(path.join(root, 'apps', 'ghost'), { recursive: true });
    write(path.join(root, 'apps', 'README.md'), 'x');
    expect(checkRepo(root)).toEqual([]);
  });

  it('checkScriptsConfig flags a bad scripts config and root script', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cov-'));
    write(path.join(root, 'package.json'), JSON.stringify({ scripts: { 'test:scripts': 'jest' } }));
    addConfig(path.join(root, 'scripts'), cfg({ collectCoverageFrom: ['src/**'] }));
    const out = checkScriptsConfig(root).join('\n');
    expect(out).toMatch(/test:scripts/);
    expect(out).toMatch(/\*\.cjs/);
  });

  it('checkScriptsConfig flags a missing scripts config and package.json', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cov-'));
    const out = checkScriptsConfig(root).join('\n');
    expect(out).toMatch(/jest.config.cjs is missing/);
    expect(out).toMatch(/test:scripts/);
  });

  it('accepts the honest exclusions (types, tests, process entry points, env stub)', () => {
    const root = makeRepo();
    const collectCoverageFrom = [
      'src/**/*.{ts,tsx}',
      '!src/**/*.d.ts',
      '!src/**/*.test.{ts,tsx}',
      '!src/**/*.test.ts',
      '!src/main.ts',
      '!src/main.tsx',
      '!src/lambda.ts',
      '!src/config/env.ts',
    ];
    const dir = makePkg(root, 'web', { config: cfg({ collectCoverageFrom }) });
    expect(checkPackage(dir)).toEqual([]);
  });

  it.each([
    ['all of src negated', ['src/**/*.ts', '!src/**/*.ts']],
    ['modules excluded', ['src/**/*.ts', '!src/**/*.module.ts']],
    ['controllers excluded', ['src/**/*.ts', '!src/**/*.controller.ts']],
    ['a narrowed include', ['src/**/*.ts', 'src/a.ts']],
    ['only a narrowed include', ['src/domain/**/*.ts']],
  ])('fails when collectCoverageFrom has %s', (_name, collectCoverageFrom) => {
    const root = makeRepo();
    const dir = makePkg(root, 'api', { config: cfg({ collectCoverageFrom }) });
    expect(checkPackage(dir).join('\n')).toMatch(/collectCoverageFrom/);
  });

  it.each([
    'jest --coverage --ci --config other.cjs',
    'jest -c other.cjs --coverage --ci',
    "jest --coverage --ci --coverageThreshold='{}'",
    'jest --coverage --ci --collectCoverageFrom=src/a.ts',
    'jest --coverage=false --ci',
    'jest --coverage',
  ])('fails when test:cov is "%s"', (testCov) => {
    const root = makeRepo();
    const dir = makePkg(root, 'api', { testCov });
    expect(checkPackage(dir).join('\n')).toMatch(/test:cov must be exactly/);
  });

  it('accepts test:cov with --passWithNoTests', () => {
    const root = makeRepo();
    const dir = makePkg(root, 'api', { testCov: 'jest --coverage --ci --passWithNoTests' });
    expect(checkPackage(dir)).toEqual([]);
  });

  it('checkScriptsConfig rejects extra exclusions and CLI overrides', () => {
    const root = makeRepo();
    addConfig(
      path.join(root, 'scripts'),
      cfg({ collectCoverageFrom: ['<rootDir>/*.cjs', '!<rootDir>/guard.cjs'] }),
    );
    write(
      path.join(root, 'package.json'),
      JSON.stringify({
        scripts: {
          'test:scripts': 'jest -c scripts/jest.config.cjs --coverage --ci --coverageThreshold={}',
        },
      }),
    );
    const out = checkScriptsConfig(root).join('\n');
    expect(out).toMatch(/"!<rootDir>\/guard.cjs" is not allowed/);
    expect(out).toMatch(/test:scripts must be exactly/);
  });

  describe('workspace discovery', () => {
    const yaml = (root, text) => write(path.join(root, 'pnpm-workspace.yaml'), text);

    it('reads globs from pnpm-workspace.yaml, including a plain infra entry', () => {
      const root = makeRepo();
      yaml(
        root,
        [
          '# comment',
          'packages:',
          "  - 'apps/*'",
          '  - "packages/*"',
          '  - infra',
          '  - tools/*',
          'onlyBuiltDependencies:',
          '  - sharp',
        ].join('\n'),
      );
      expect(workspaceGlobs(root)).toEqual(['apps/*', 'packages/*', 'infra', 'tools/*']);
      makePkg(root, 'api');
      write(path.join(root, 'infra', 'package.json'), JSON.stringify({ name: 'infra' }));
      expect(packageDirs(root).map((d) => path.basename(d))).toEqual(['api', 'infra']);
      const out = checkRepo(root).join('\n');
      expect(out).toMatch(/infra: jest.config.cjs is missing/);
      expect(out).toMatch(/infra: package.json scripts.test:cov/);
    });

    it('a workspace entry without package.json is skipped', () => {
      const root = makeRepo();
      yaml(root, 'packages:\n  - infra\n');
      fs.mkdirSync(path.join(root, 'infra'));
      expect(checkRepo(root)).toEqual([]);
    });

    it('fails closed on an unsupported glob', () => {
      const root = makeRepo();
      yaml(root, 'packages:\n  - "apps/**"\n  - "*/x/*"\n');
      const out = checkRepo(root).join('\n');
      expect(out).toMatch(/"apps\/\*\*" is not supported/);
      expect(out).toMatch(/"\*\/x\/\*" is not supported/);
    });

    it('defaults to apps/* and packages/* without a workspace file', () => {
      expect(workspaceGlobs(makeRepo())).toEqual(['apps/*', 'packages/*']);
    });
  });

  it('main returns 1 and writes to stderr on a bad repo', () => {
    const root = makeRepo();
    makePkg(root, 'api', { config: null });
    const err = [];
    const code = main(['--root', root], {
      cwd: root,
      stdout: () => {},
      stderr: (s) => err.push(s),
    });
    expect(code).toBe(1);
    expect(err.join('')).toMatch(/apps\/api: jest.config.cjs is missing/);
  });

  it('main returns 0 and prints OK on a good repo (default cwd)', () => {
    const root = makeRepo();
    makePkg(root, 'api');
    const out = [];
    const code = main([], { cwd: root, stdout: (s) => out.push(s), stderr: () => {} });
    expect(code).toBe(0);
    expect(out.join('')).toMatch(/coverage config OK \(1 packages checked\)/);
  });
});
