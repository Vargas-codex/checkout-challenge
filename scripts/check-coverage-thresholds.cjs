'use strict';
// Coverage-config gate (D-13): fails when a workspace package has no jest.config.cjs
// or when any coverage threshold is missing or below MIN.
const fs = require('node:fs');
const path = require('node:path');

const MIN = 80;
const METRICS = ['statements', 'branches', 'functions', 'lines'];
const BAD_CONFIGS = ['jest.config.ts', 'jest.config.js', 'jest.config.mjs', 'jest.config.json'];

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
  const testCov = pkg.scripts && pkg.scripts['test:cov'];
  if (typeof testCov !== 'string' || !testCov.includes('--coverage')) {
    failures.push('package.json scripts.test:cov must contain --coverage');
  }
  if (!config) return failures;
  checkThresholds(config, failures);
  const from = config.collectCoverageFrom;
  if (!Array.isArray(from) || !from.some((entry) => String(entry).startsWith('src/'))) {
    failures.push('collectCoverageFrom must include at least one entry starting with src/');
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
  const testScripts = pkg.scripts && pkg.scripts['test:scripts'];
  if (typeof testScripts !== 'string' || !testScripts.includes('--coverage')) {
    failures.push('root package.json scripts.test:scripts must contain --coverage');
  }
  if (!config) return failures;
  checkThresholds(config, failures);
  const from = config.collectCoverageFrom;
  if (!Array.isArray(from) || !from.some((entry) => String(entry).includes('*.cjs'))) {
    failures.push('collectCoverageFrom must reference *.cjs');
  }
  return failures;
}

function packageDirs(rootDir) {
  const dirs = [];
  for (const group of ['apps', 'packages']) {
    const base = path.join(rootDir, group);
    if (!fs.existsSync(base)) continue;
    for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
      const dir = path.join(base, entry.name);
      if (entry.isDirectory() && fs.existsSync(path.join(dir, 'package.json'))) dirs.push(dir);
    }
  }
  return dirs;
}

function checkRepo(rootDir) {
  const failures = checkScriptsConfig(rootDir).map((msg) => `scripts: ${msg}`);
  for (const dir of packageDirs(rootDir)) {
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

module.exports = { MIN, checkPackage, checkScriptsConfig, checkRepo, main };

/* istanbul ignore next */
if (require.main === module) {
  process.exitCode = main(process.argv.slice(2), {
    cwd: process.cwd(),
    stdout: (s) => process.stdout.write(s),
    stderr: (s) => process.stderr.write(s),
  });
}
