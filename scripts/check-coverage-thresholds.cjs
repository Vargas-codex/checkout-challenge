'use strict';
// Coverage-config gate (D-13): fails when a workspace package has no jest.config.cjs,
// when any coverage threshold is missing or below MIN, when collectCoverageFrom excludes
// more than the honest entry points, or when the coverage script can override the config.
const fs = require('node:fs');
const path = require('node:path');

const MIN = 80;
const METRICS = ['statements', 'branches', 'functions', 'lines'];
const BAD_CONFIGS = ['jest.config.ts', 'jest.config.js', 'jest.config.mjs', 'jest.config.json'];
// The coverage script must be exactly this, so no CLI flag can override the checked config.
const TEST_COV_RE = /^jest --coverage --ci(?: --passWithNoTests)?$/;
const TEST_SCRIPTS = 'jest -c scripts/jest.config.cjs --coverage --ci';
// Include globs: the whole src tree only.
const INCLUDE_RE = /^src\/\*\*\/\*\.(?:ts|tsx|\{ts,tsx\})$/;
// Exclusions allowed by CLAUDE.md: type declarations, tests and the process entry points.
const ALLOWED_EXCLUDES = new Set([
  '!src/**/*.d.ts',
  '!src/**/*.test.ts',
  '!src/**/*.test.tsx',
  '!src/**/*.test.{ts,tsx}',
  '!src/main.ts',
  '!src/main.tsx',
  '!src/lambda.ts',
  '!src/config/env.ts',
]);
const SCRIPTS_INCLUDE = '<rootDir>/*.cjs';
const SCRIPTS_EXCLUDES = new Set(['!<rootDir>/jest.config.cjs']);
const DEFAULT_WORKSPACES = ['apps/*', 'packages/*'];

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function checkThresholds(config, failures) {
  const threshold = config.coverageThreshold;
  if (!threshold || typeof threshold !== 'object' || !threshold.global) {
    failures.push('coverageThreshold.global is missing');
    return;
  }
  for (const metric of METRICS) {
    const value = threshold.global[metric];
    if (typeof value !== 'number') {
      failures.push(`coverageThreshold.global.${metric} is missing`);
    } else if (value < MIN) {
      failures.push(`coverageThreshold.global.${metric} is ${value}, minimum is ${MIN}`);
    }
  }
  for (const [key, override] of Object.entries(threshold)) {
    if (key === 'global' || !override || typeof override !== 'object') continue;
    for (const [metric, value] of Object.entries(override)) {
      if (typeof value === 'number' && value < MIN) {
        failures.push(
          `coverageThreshold override "${key}" ${metric} is ${value}, minimum is ${MIN}`,
        );
      }
    }
  }
}

function checkConfigFile(dir, failures) {
  for (const name of BAD_CONFIGS) {
    if (fs.existsSync(path.join(dir, name))) {
      failures.push(`jest config must be jest.config.cjs (found ${name})`);
    }
  }
  const file = path.join(dir, 'jest.config.cjs');
  if (!fs.existsSync(file)) {
    failures.push('jest.config.cjs is missing');
    return null;
  }
  return require(file);
}

function checkPackage(dir) {
  const failures = [];
  const config = checkConfigFile(dir, failures);
  const pkgFile = path.join(dir, 'package.json');
  const pkg = fs.existsSync(pkgFile) ? readJson(pkgFile) : {};
  const testCov = pkg.scripts?.['test:cov'];
  if (typeof testCov !== 'string' || !TEST_COV_RE.test(testCov.trim())) {
    failures.push('package.json scripts.test:cov must be exactly "jest --coverage --ci"');
  }
  if (!config) return failures;
  checkThresholds(config, failures);
  const from = config.collectCoverageFrom;
  if (!Array.isArray(from) || !from.some((entry) => INCLUDE_RE.test(String(entry)))) {
    failures.push('collectCoverageFrom must include src/**/*.ts (or .tsx / .{ts,tsx})');
  }
  for (const entry of Array.isArray(from) ? from.map(String) : []) {
    if (entry.startsWith('!') ? !ALLOWED_EXCLUDES.has(entry) : !INCLUDE_RE.test(entry)) {
      failures.push(`collectCoverageFrom entry "${entry}" is not allowed`);
    }
  }
  const ignores = config.coveragePathIgnorePatterns;
  if (Array.isArray(ignores) && ignores.some((entry) => String(entry).includes('src'))) {
    failures.push('coveragePathIgnorePatterns must not ignore src');
  }
  return failures;
}

function checkScriptsConfig(rootDir) {
  const failures = [];
  const dir = path.join(rootDir, 'scripts');
  const config = checkConfigFile(dir, failures);
  const pkgFile = path.join(rootDir, 'package.json');
  const pkg = fs.existsSync(pkgFile) ? readJson(pkgFile) : {};
  const testScripts = pkg.scripts?.['test:scripts'];
  if (typeof testScripts !== 'string' || testScripts.trim() !== TEST_SCRIPTS) {
    failures.push(`root package.json scripts.test:scripts must be exactly "${TEST_SCRIPTS}"`);
  }
  if (!config) return failures;
  checkThresholds(config, failures);
  const from = config.collectCoverageFrom;
  if (!Array.isArray(from) || !from.includes(SCRIPTS_INCLUDE)) {
    failures.push(`collectCoverageFrom must include ${SCRIPTS_INCLUDE} (*.cjs)`);
  }
  for (const entry of Array.isArray(from) ? from.map(String) : []) {
    if (entry !== SCRIPTS_INCLUDE && !SCRIPTS_EXCLUDES.has(entry)) {
      failures.push(`collectCoverageFrom entry "${entry}" is not allowed`);
    }
  }
  return failures;
}

// `packages:` globs from pnpm-workspace.yaml (the same list pnpm uses).
function workspaceGlobs(rootDir) {
  const file = path.join(rootDir, 'pnpm-workspace.yaml');
  if (!fs.existsSync(file)) return DEFAULT_WORKSPACES;
  const globs = [];
  let inPackages = false;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (/^\S/.test(line)) {
      inPackages = /^packages:\s*$/.test(line);
      continue;
    }
    const match = inPackages ? /^\s+-\s+['"]?([^'"#\s]+)['"]?\s*$/.exec(line) : null;
    if (match) globs.push(match[1]);
  }
  return globs;
}

function hasPackageJson(dir) {
  return fs.existsSync(path.join(dir, 'package.json'));
}

// Package directories directly under `base` (the `<dir>/*` workspace form).
function childPackageDirs(base) {
  if (!fs.existsSync(base)) return [];
  return fs
    .readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(base, entry.name))
    .filter(hasPackageJson);
}

function resolveWorkspaces(rootDir) {
  const dirs = [];
  const failures = [];
  for (const glob of workspaceGlobs(rootDir)) {
    if (glob.endsWith('/*') && !glob.slice(0, -2).includes('*')) {
      dirs.push(...childPackageDirs(path.join(rootDir, glob.slice(0, -2))));
    } else if (glob.includes('*')) {
      failures.push(`workspace glob "${glob}" is not supported by the coverage gate`);
    } else if (hasPackageJson(path.join(rootDir, glob))) {
      dirs.push(path.join(rootDir, glob));
    }
  }
  return { dirs, failures };
}

function packageDirs(rootDir) {
  return resolveWorkspaces(rootDir).dirs;
}

function checkRepo(rootDir) {
  const failures = checkScriptsConfig(rootDir).map((msg) => `scripts: ${msg}`);
  const workspaces = resolveWorkspaces(rootDir);
  for (const msg of workspaces.failures) failures.push(`pnpm-workspace.yaml: ${msg}`);
  for (const dir of workspaces.dirs) {
    const rel = path.relative(rootDir, dir).split(path.sep).join('/');
    for (const msg of checkPackage(dir)) failures.push(`${rel}: ${msg}`);
  }
  return failures;
}

function main(argv, io) {
  const idx = argv.indexOf('--root');
  const root = idx >= 0 && argv[idx + 1] ? path.resolve(argv[idx + 1]) : io.cwd;
  const failures = checkRepo(root);
  if (failures.length > 0) {
    for (const line of failures) io.stderr(`${line}\n`);
    return 1;
  }
  io.stdout(`coverage config OK (${packageDirs(root).length} packages checked)\n`);
  return 0;
}

module.exports = {
  MIN,
  checkPackage,
  checkScriptsConfig,
  checkRepo,
  packageDirs,
  workspaceGlobs,
  main,
};

/* istanbul ignore next */
if (require.main === module) {
  process.exitCode = main(process.argv.slice(2), {
    cwd: process.cwd(),
    stdout: (s) => process.stdout.write(s),
    stderr: (s) => process.stderr.write(s),
  });
}
