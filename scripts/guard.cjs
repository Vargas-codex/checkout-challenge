'use strict';
// Guard CLI (D-08). Wires argv, git, fs and streams to guard-core; the rules live there.
// Exit codes: 0 ok, 1 violation, 2 configuration or runtime error.

const nodeFs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const core = require('./guard-core.cjs');

const DIST_EXTENSIONS = new Set([
  '.js',
  '.mjs',
  '.cjs',
  '.css',
  '.html',
  '.map',
  '.json',
  '.txt',
  '.svg',
]);
const COMMIT_MARK = '@@COMMIT@@';
const MODES = ['staged', 'commit-msg', 'branch', 'tree', 'history', 'dist', 'ci'];

const FIXED_GIT_DIRS = [
  '/usr/bin',
  '/usr/local/bin',
  '/bin',
  '/opt/homebrew/bin',
  String.raw`C:\Program Files\Git\cmd`,
  String.raw`C:\Program Files\Git\bin`,
];

// Resolve git to an absolute path from fixed system directories only (never from PATH).
function resolveGit(exists = nodeFs.existsSync, dirs = FIXED_GIT_DIRS) {
  for (const dir of dirs) {
    for (const name of ['git', 'git.exe']) {
      const candidate = dir.includes('\\') ? `${dir}\\${name}` : `${dir}/${name}`;
      if (exists(candidate)) return candidate;
    }
  }
  throw new Error('git executable not found in fixed system directories');
}

function defaultGit(cwd, gitPath = resolveGit()) {
  return (args) => {
    const res = spawnSync(gitPath, args, { cwd, maxBuffer: 1 << 30 });
    if (res.error || res.status !== 0) throw new Error(`git ${args[0]} failed`);
    return res.stdout;
  };
}

function text(value) {
  return Buffer.from(value === undefined || value === null ? '' : value).toString('utf8');
}

function scanBuffer(buf, file, ctx, mode) {
  const content = core.decodeText(buf, file);
  if (content === null) return [];
  return core.scanText(content, file, { termRules: ctx.termRules, mode });
}

function scanName(name, ctx, mode) {
  return core.scanText(name, '(name)', { termRules: ctx.termRules, mode, label: name });
}

function scanStaged(ctx) {
  const names = text(ctx.git(['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR']))
    .split('\0')
    .filter(Boolean);
  const hits = [];
  for (const name of names) {
    hits.push(
      ...scanName(name, ctx, 'staged'),
      ...scanBuffer(Buffer.from(ctx.git(['show', `:${name}`])), name, ctx, 'staged'),
    );
  }
  return hits;
}

function scanCommitMsg(file, ctx) {
  const raw = text(ctx.fs.readFileSync(file, 'utf8'));
  const body = raw
    .split(/\r?\n/)
    .filter((line) => !line.startsWith('#'))
    .join('\n');
  return core.scanText(body, 'commit-message', { termRules: ctx.termRules, mode: 'text' });
}

function scanBranches(names, ctx) {
  return names.flatMap((name) => core.checkBranchName(name, ctx.termRules));
}

function scanTree(ctx) {
  const files = text(ctx.git(['ls-files', '-z']))
    .split('\0')
    .filter(Boolean);
  const hits = [];
  for (const file of files) {
    if (file.split('/').includes('node_modules')) continue;
    hits.push(...scanName(file, ctx, 'tree'));
    let buf;
    try {
      buf = ctx.fs.readFileSync(path.join(ctx.cwd, file));
    } catch {
      continue;
    }
    hits.push(...scanBuffer(buf, file, ctx, 'tree'));
  }
  return hits;
}

// Messages, identities and added lines of the commits selected by `revs` (git log syntax).
function scanCommits(ctx, revs) {
  const hits = [];
  const meta = text(ctx.git(['log', '--format=%x01%h%x02%an <%ae>%x02%cn <%ce>%x02%B', ...revs]));
  for (const chunk of meta.split('\x01').filter(Boolean)) {
    const [sha, author, committer, body] = chunk.split('\x02');
    const message = [author, committer, body].join('\n');
    hits.push(
      ...core.scanText(message, 'commit', { termRules: ctx.termRules, mode: 'text', label: sha }),
    );
  }
  const patch = text(
    ctx.git([
      'log',
      '-p',
      '-U0',
      '--text',
      '--no-color',
      '--diff-merges=first-parent',
      `--format=${COMMIT_MARK}%h`,
      ...revs,
    ]),
  );
  for (const chunk of patch.split(COMMIT_MARK).filter(Boolean)) {
    const newline = chunk.indexOf('\n');
    const sha = (newline === -1 ? chunk : chunk.slice(0, newline)).trim();
    const added = core.addedLinesFromPatch(newline === -1 ? '' : chunk.slice(newline + 1));
    for (const { file, text: line } of added) {
      if (core.isKnownBinaryPath(file)) continue;
      // --text prints UTF-16 and NUL-padded blobs as lines; drop the NULs before matching.
      const clean = line.replaceAll('\0', '');
      hits.push(
        ...core.scanText(clean, file, { termRules: ctx.termRules, mode: 'history', label: sha }),
      );
    }
  }
  // Every path touched, including renames, empty files, binaries and merge resolutions.
  const names = text(
    ctx.git([
      'log',
      '-z',
      '--name-only',
      '-M',
      '--diff-merges=first-parent',
      '--format=%x01%h',
      ...revs,
    ]),
  );
  for (const { sha, files } of core.parseNameLog(names)) {
    for (const file of files) {
      hits.push(
        ...core.scanText(file, '(name)', { termRules: ctx.termRules, mode: 'history', label: sha }),
      );
    }
  }
  return hits;
}

function scanHistory(ctx) {
  const hits = scanCommits(ctx, ['--all']);
  const refs = text(ctx.git(['for-each-ref', '--format=%(refname)']))
    .split(/\r?\n/)
    .filter(Boolean);
  refs.forEach((ref, i) => {
    hits.push(
      ...core.scanText(ref, 'ref', { termRules: ctx.termRules, mode: 'text', label: `ref#${i}` }),
    );
  });
  return hits;
}

// Revisions a push would publish: remote..local, or everything no remote has yet.
function pushRevs(update, ctx) {
  if (!core.isZeroSha(update.remoteSha)) {
    try {
      ctx.git(['cat-file', '-e', `${update.remoteSha}^{commit}`]);
      return [`${update.remoteSha}..${update.localSha}`];
    } catch {
      // The remote tip is not known locally: fall back to the unpublished-commit range.
    }
  }
  return [update.localSha, '--not', '--remotes'];
}

// pre-push: no direct push to main, branch names, and the content of every commit published.
// GUARD_ALLOW_PUSH_MAIN=1 is the explicit, one-off escape hatch for the main check.
function scanPush(ctx) {
  const updates = core.parsePrePushUpdates(readStdin(ctx.stdin));
  const hits = core.checkPushTargets(updates, ctx.env.GUARD_ALLOW_PUSH_MAIN === '1');
  hits.push(...scanBranches(core.branchNamesFromUpdates(updates), ctx));
  for (const update of updates) hits.push(...scanCommits(ctx, pushRevs(update, ctx)));
  return hits;
}

function walk(dir, ctx, out) {
  for (const entry of ctx.fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, ctx, out);
    else if (DIST_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) out.push(full);
  }
}

function defaultDistDirs(ctx) {
  const appsDir = path.join(ctx.cwd, 'apps');
  if (!ctx.fs.existsSync(appsDir)) return [];
  return ctx.fs
    .readdirSync(appsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => path.join(appsDir, e.name, 'dist'))
    .filter((dir) => ctx.fs.existsSync(dir));
}

function scanDist(dirsArg, ctx) {
  let dirs = dirsArg.map((d) => path.resolve(ctx.cwd, d));
  if (dirs.length === 0) {
    dirs = defaultDistDirs(ctx);
    if (dirs.length === 0) {
      ctx.stdout.write('guard: no dist directories\n');
      return [];
    }
  } else if (!dirs.every((d) => ctx.fs.existsSync(d))) {
    throw new Error('dist directory not found');
  }
  const files = [];
  for (const dir of dirs) walk(dir, ctx, files);
  const hits = [];
  for (const file of files) {
    const rel = path.relative(ctx.cwd, file).split(path.sep).join('/');
    hits.push(...scanBuffer(ctx.fs.readFileSync(file), rel, ctx, 'dist'));
  }
  return hits;
}

function scanCi(ctx) {
  const env = ctx.env;
  const hits = [...scanTree(ctx), ...scanHistory(ctx)];
  if (env.GUARD_HEAD_REF) hits.push(...scanBranches([env.GUARD_HEAD_REF], ctx));
  for (const [label, value] of [
    ['pr-title', env.GUARD_PR_TITLE],
    ['pr-body', env.GUARD_PR_BODY],
  ]) {
    if (value)
      hits.push(...core.scanText(value, label, { termRules: ctx.termRules, mode: 'text' }));
  }
  return hits;
}

function readStdin(stdin) {
  if (typeof stdin === 'function') return stdin();
  return stdin || '';
}

function dispatch(mode, rest, flags, ctx) {
  switch (mode) {
    case 'staged':
      return scanStaged(ctx);
    case 'commit-msg':
      return scanCommitMsg(rest[0], ctx);
    case 'branch': {
      if (flags.has('--stdin')) return scanPush(ctx);
      const name = rest[0] || text(ctx.git(['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
      return scanBranches([name], ctx);
    }
    case 'tree':
      return scanTree(ctx);
    case 'history':
      return scanHistory(ctx);
    case 'dist':
      return scanDist(rest, ctx);
    default:
      return scanCi(ctx);
  }
}

function run(argv, opts = {}) {
  const env = opts.env || {};
  const cwd = opts.cwd || process.cwd();
  const stdout = opts.stdout || process.stdout;
  const stderr = opts.stderr || process.stderr;
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const [mode, ...rest] = argv.filter((a) => !a.startsWith('--'));

  if (!MODES.includes(mode)) {
    stderr.write(`guard: usage: guard.cjs <${MODES.join('|')}> [--require-terms] [--quiet]\n`);
    return 2;
  }

  const fsImpl = opts.fs || nodeFs;
  const loaded = core.loadTerms({
    env,
    cwd,
    readFile: (file) => fsImpl.readFileSync(file, 'utf8'),
  });
  if (env.GITHUB_ACTIONS === 'true') {
    for (const line of core.maskCommands(loaded.terms)) stdout.write(`${line}\n`);
  }
  if (loaded.source === 'none') {
    if (flags.has('--require-terms')) {
      stderr.write('guard: FORBIDDEN_TERMS not configured\n');
      return 2;
    }
    stderr.write('guard: warning: no forbidden terms configured, running secret rules only\n');
  }

  const ctx = {
    env,
    cwd,
    fs: fsImpl,
    stdout,
    stdin: opts.stdin,
    git: opts.git || defaultGit(cwd),
    termRules: core.buildTermRules(loaded.terms),
  };

  let hits;
  try {
    hits = dispatch(mode, rest, flags, ctx);
  } catch (err) {
    stderr.write(`guard: error: ${err.message}\n`);
    return 2;
  }

  if (hits.length > 0) {
    for (const hit of hits) stderr.write(`${core.formatHit(hit, ctx.termRules)}\n`);
    stderr.write(`guard: ${hits.length} violation(s)\n`);
    return 1;
  }
  if (!flags.has('--quiet')) stdout.write(`guard: OK (${mode})\n`);
  return 0;
}

module.exports = { run, resolveGit, defaultGit };

if (require.main === module) {
  process.exitCode = run(process.argv.slice(2), {
    env: process.env,
    cwd: process.cwd(),
    stdin: () => {
      try {
        return nodeFs.readFileSync(0, 'utf8');
      } catch {
        return '';
      }
    },
  });
}
