'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { run } = require('../guard.cjs');

// Synthetic term and secret-shaped fixtures are built at runtime (see guard-core tests).
const TERM = ['qzx', 'guard', 'proof'].join('');
const sha40 = 'ab'.repeat(20);
const hex40 = 'cd'.repeat(20);
const pubKey = 'pu' + 'b_' + 'stagtest_' + 'a1'.repeat(10);
const GUARD = path.join(__dirname, '..', 'guard.cjs');

// One added file in `git log -p -U0` shape.
const addFile = (file, lines) =>
  [
    `diff --git a/${file} b/${file}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${file}`,
    `@@ -0,0 +1,${lines.length} @@`,
    ...lines.map((l) => `+${l}`),
  ].join('\n');

function sink() {
  const s = { out: '', write: (c) => (s.out += c) };
  return s;
}

function exec(argv, { env = {}, git = () => '', files = {}, stdin, cwd = '/repo' } = {}) {
  const stdout = sink();
  const stderr = sink();
  const fsFake = {
    readFileSync: (p) => {
      const key = String(p).replace(/\\/g, '/');
      const hit = Object.keys(files).find((k) => key === k || key.endsWith(`/${k}`));
      if (hit === undefined) throw new Error('ENOENT');
      return Buffer.from(files[hit]);
    },
    existsSync: () => false,
    readdirSync: () => [],
  };
  const code = run(argv, {
    env: { FORBIDDEN_TERMS: TERM, ...env },
    cwd,
    git: (args) => git(args.join(' ')),
    fs: fsFake,
    stdin,
    stdout,
    stderr,
  });
  return { code, out: stdout.out, err: stderr.out, all: stdout.out + stderr.out };
}

describe('run: general', () => {
  test('unknown mode exits 2 with usage', () => {
    expect(exec(['nope']).code).toBe(2);
    expect(exec([]).code).toBe(2);
  });

  test('without terms: warns and keeps going; --require-terms exits 2', () => {
    const warn = exec(['tree'], { env: { FORBIDDEN_TERMS: '' }, git: () => '' });
    expect(warn.code).toBe(0);
    expect(warn.err).toContain('warning');
    const req = exec(['tree', '--require-terms'], { env: { FORBIDDEN_TERMS: '' } });
    expect(req.code).toBe(2);
    expect(req.err).toContain('FORBIDDEN_TERMS not configured');
  });

  test('prints mask commands in GitHub Actions only', () => {
    const on = exec(['tree', '--quiet'], { env: { GITHUB_ACTIONS: 'true' } });
    expect(on.out).toBe(`::add-mask::${TERM}\n`);
    expect(exec(['tree', '--quiet']).out).toBe('');
  });

  test('git failures exit 2 without leaking details', () => {
    const r = exec(['tree'], {
      git: () => {
        throw new Error('git ls-files failed');
      },
    });
    expect(r.code).toBe(2);
  });

  test('reads the terms file when env is empty', () => {
    const stdout = sink();
    const stderr = sink();
    const code = run(['tree'], {
      env: {},
      cwd: '/repo',
      git: () => 'a.txt\0',
      fs: {
        readFileSync: (p) => (String(p).endsWith('.guard-terms') ? TERM : Buffer.from(`x ${TERM}`)),
      },
      stdout,
      stderr,
    });
    expect(code).toBe(1);
    expect(stderr.out + stdout.out).not.toContain(TERM);
  });
});

describe('run: staged', () => {
  const diff = 'diff --cached --name-only -z --diff-filter=ACMR';

  test('clean content passes', () => {
    const r = exec(['staged'], { git: (c) => (c === diff ? 'a.txt\0' : 'hello') });
    expect(r.code).toBe(0);
    expect(r.out).toContain('guard: OK (staged)');
  });

  test('term in content and in the file name are reported redacted', () => {
    const r = exec(['staged'], {
      git: (c) => (c === diff ? `${TERM}.txt\0b.txt\0` : `line\n${TERM}`),
    });
    expect(r.code).toBe(1);
    expect(r.err).toContain('violation(s)');
    expect(r.all).not.toContain(TERM);
  });

  test('secret-shaped content is rejected and known binaries are skipped', () => {
    const git = (c) => {
      if (c === diff) return 'a.txt\0bin.png\0';
      return c === 'show :bin.png'
        ? Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(TERM)])
        : `k=${pubKey}`;
    };
    const r = exec(['staged'], { git });
    expect(r.code).toBe(1);
    expect(r.err).toContain('KEY_PUBLIC_PRIVATE a.txt:1');
    expect(r.err).not.toContain('bin.png');
  });

  test('UTF-16 files and files with a stray NUL are still scanned', () => {
    const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`k=${pubKey}`, 'utf16le')]);
    const nul = Buffer.concat([Buffer.from([0]), Buffer.from(`x ${TERM}`)]);
    const git = (c) => {
      if (c === diff) return 'notes.txt\0bin.dat\0';
      return c === 'show :notes.txt' ? utf16 : nul;
    };
    const r = exec(['staged'], { git });
    expect(r.code).toBe(1);
    expect(r.err).toContain('KEY_PUBLIC_PRIVATE notes.txt:1');
    expect(r.err).toContain('TERM#0 bin.dat:1');
    expect(r.all).not.toContain(TERM);
  });
});

describe('run: commit-msg', () => {
  test('ignores comment lines and rejects a term', () => {
    const ok = exec(['commit-msg', 'MSG'], { files: { MSG: `feat: ok\n# ${TERM}\n` } });
    expect(ok.code).toBe(0);
    const bad = exec(['commit-msg', 'MSG'], { files: { MSG: `feat: ${TERM}\r\n` } });
    expect(bad.code).toBe(1);
    expect(bad.all).not.toContain(TERM);
  });

  test('commit message with a full git sha is accepted', () => {
    expect(exec(['commit-msg', 'MSG'], { files: { MSG: `revert ${sha40}\n` } }).code).toBe(0);
  });
});

describe('run: branch', () => {
  test('uses the explicit name or the current branch', () => {
    expect(exec(['branch', 'feat/guards']).code).toBe(0);
    expect(exec(['branch'], { git: () => 'feat/guards\n' }).code).toBe(0);
    expect(exec(['branch'], { git: () => 'WIP\n' }).code).toBe(1);
  });

  test('--stdin accepts a function or a string and skips deletions', () => {
    const zero = '0'.repeat(40);
    const good = `refs/heads/feat/a ${sha40} refs/heads/feat/a ${zero}\n`;
    expect(exec(['branch', '--stdin'], { stdin: () => good }).code).toBe(0);
    expect(exec(['branch', '--stdin'], { stdin: good }).code).toBe(0);
    expect(exec(['branch', '--stdin']).code).toBe(0);
    const bad = `refs/heads/feat/${TERM} ${sha40} refs/heads/feat/x ${zero}\n`;
    const r = exec(['branch', '--stdin'], { stdin: bad });
    expect(r.code).toBe(1);
    expect(r.all).not.toContain(TERM);
    const del = `(delete) ${zero} refs/heads/Bad ${sha40}\n`;
    expect(exec(['branch', '--stdin'], { stdin: del }).code).toBe(0);
  });

  test('--stdin rejects a direct push to main unless GUARD_ALLOW_PUSH_MAIN=1', () => {
    const zero = '0'.repeat(40);
    const toMain = `refs/heads/main ${sha40} refs/heads/main ${zero}\n`;
    const r = exec(['branch', '--stdin'], { stdin: toMain });
    expect(r.code).toBe(1);
    expect(r.err).toContain('PUSH_TO_MAIN main');
    const fromFeature = `refs/heads/feat/a ${sha40} refs/heads/main ${zero}\n`;
    expect(exec(['branch', '--stdin'], { stdin: fromFeature }).code).toBe(1);
    const allowed = { stdin: toMain, env: { GUARD_ALLOW_PUSH_MAIN: '1' } };
    expect(exec(['branch', '--stdin'], allowed).code).toBe(0);
    const notOne = { stdin: toMain, env: { GUARD_ALLOW_PUSH_MAIN: 'true' } };
    expect(exec(['branch', '--stdin'], notOne).code).toBe(1);
  });

  describe('--stdin also scans the content being pushed', () => {
    const zero = '0'.repeat(40);
    const local = 'cd'.repeat(20);
    const remote = 'ef'.repeat(20);
    const MARK = '@@COMMIT@@';
    const fake = ({ known = true, patch = '', meta = '' } = {}) => {
      const calls = [];
      const git = (c) => {
        calls.push(c);
        if (c.startsWith('cat-file')) {
          if (!known) throw new Error('git cat-file failed');
          return '';
        }
        if (c.startsWith('log -z')) return '';
        return c.startsWith('log --format=') ? meta : patch;
      };
      return { calls, git };
    };

    test('new branch: scans commits no remote has, and reports a term in an added line', () => {
      const patch = `${MARK}abc1234\n${addFile('a.txt', [`x ${TERM}`])}\n`;
      const { calls, git } = fake({ patch });
      const stdin = `refs/heads/feat/a ${local} refs/heads/feat/a ${zero}\n`;
      const r = exec(['branch', '--stdin'], { stdin, git });
      expect(r.code).toBe(1);
      expect(r.err).toContain('TERM#0 abc1234');
      expect(r.all).not.toContain(TERM);
      expect(calls.some((c) => c.endsWith(`${local} --not --remotes`))).toBe(true);
      expect(calls.some((c) => c.startsWith('cat-file'))).toBe(false);
    });

    test('existing branch: scans remote..local and reports a secret or a term in a message', () => {
      const meta = `\x01abc1234\x02A <a@x.invalid>\x02C <c@x.invalid>\x02fix: ${TERM}`;
      const patch = `${MARK}abc1234\n${addFile('src/a.ts', [`k=${pubKey}`])}\n`;
      const { calls, git } = fake({ meta, patch });
      const stdin = `refs/heads/feat/a ${local} refs/heads/feat/a ${remote}\n`;
      const r = exec(['branch', '--stdin'], { stdin, git });
      expect(r.code).toBe(1);
      expect(r.err).toContain('KEY_PUBLIC_PRIVATE abc1234');
      expect(r.err).toContain('TERM#0 abc1234');
      expect(r.all).not.toContain(TERM);
      expect(calls).toContain(`cat-file -e ${remote}^{commit}`);
      expect(calls.some((c) => c.endsWith(` ${remote}..${local}`))).toBe(true);
    });

    test('unknown remote tip falls back to the unpublished range; clean pushes pass', () => {
      const { calls, git } = fake({ known: false });
      const stdin = `refs/tags/v1 ${local} refs/tags/v1 ${remote}\n`;
      expect(exec(['branch', '--stdin'], { stdin, git }).code).toBe(0);
      expect(calls.some((c) => c.endsWith(`${local} --not --remotes`))).toBe(true);
    });
  });
});

describe('run: tree', () => {
  test('scans tracked files, skipping node_modules and unreadable entries', () => {
    const git = () => 'a.md\0node_modules/x.js\0gone.txt\0bin.dat\0';
    const files = {
      'a.md': `see ${sha40}`,
      'node_modules/x.js': `k=${pubKey}`,
      'bin.dat': Buffer.from([0, 1]),
    };
    expect(exec(['tree'], { git, files }).code).toBe(0);
  });

  test('reports a secret in a tracked file', () => {
    const r = exec(['tree'], { git: () => 'src/a.ts\0', files: { 'src/a.ts': `k=${pubKey}` } });
    expect(r.code).toBe(1);
    expect(r.err).toContain('KEY_PUBLIC_PRIVATE src/a.ts:1');
  });
});

describe('run: history', () => {
  const MARK = '@@COMMIT@@';
  const gitFor =
    ({ meta = '', refs = '', patch = '', names = '' }) =>
    (c) => {
      if (c.startsWith('log --format=')) return meta;
      if (c.startsWith('log -z')) return names;
      if (c.startsWith('for-each-ref')) return refs;
      return patch;
    };
  const commit = (sha, body) => `\x01${sha}\x02A <a@x.invalid>\x02C <c@x.invalid>\x02${body}`;

  test('clean history passes, including full shas in messages and markdown', () => {
    const patch = [`${MARK}abc1234`, '', addFile('n.md', [`commit ${sha40}`])].join('\n');
    const git = gitFor({
      meta: commit('abc1234', `revert ${sha40}\n`),
      refs: 'refs/heads/main\nrefs/remotes/origin/main\n',
      patch,
    });
    expect(exec(['history'], { git }).code).toBe(0);
    expect(exec(['history'], { git: gitFor({}) }).code).toBe(0);
  });

  test('term in message, ref, added line and added file name', () => {
    const patch = [`${MARK}abc1234`, addFile('a.txt', [TERM]), `${MARK}def5678`].join('\n');
    const names = `\x01abc1234\0\n${TERM}.txt\0`;
    const git = gitFor({
      meta: commit('abc1234', TERM),
      refs: `refs/heads/feat/${TERM}\n`,
      patch,
      names,
    });
    const r = exec(['history'], { git });
    expect(r.code).toBe(1);
    expect(r.err).toContain('TERM#0 abc1234');
    expect(r.err).toContain('TERM#0 ref#0');
    expect(r.err.match(/TERM#0/g)).toHaveLength(4);
    expect(r.all).not.toContain(TERM);
  });

  test('UTF-16 lines are scanned without NULs; known binary files are skipped', () => {
    const wide = [...TERM].join('\0');
    const patch = [
      `${MARK}abc1234`,
      addFile('notes.txt', [`\0${wide}\0`]),
      addFile('logo.png', [`\0${TERM}`]),
    ].join('\n');
    const r = exec(['history'], { git: gitFor({ patch }) });
    expect(r.code).toBe(1);
    expect(r.err.match(/TERM#0/g)).toHaveLength(1);
    expect(r.all).not.toContain(TERM);
  });

  test('names come from the name log: renames, empty files and merges are covered', () => {
    const names = [
      `\x01abc1234\0\nsrc/${TERM}-renamed.ts\0`,
      `\x01def5678\0\nempty-${TERM}\0`,
      '\x01aaa1111\0',
    ].join('');
    const calls = [];
    const git = (c) => {
      calls.push(c);
      return gitFor({ names })(c);
    };
    const r = exec(['history'], { git });
    expect(r.code).toBe(1);
    expect(r.err).toContain('TERM#0 abc1234');
    expect(r.err).toContain('TERM#0 def5678');
    expect(r.all).not.toContain(TERM);
    const logs = calls.filter((c) => c.startsWith('log -p') || c.startsWith('log -z'));
    expect(logs).toHaveLength(2);
    for (const c of logs) expect(c).toContain('--diff-merges=first-parent');
  });

  test('a header-shaped added line cannot relabel content into an allowlisted path', () => {
    const patch = [
      `${MARK}abc1234`,
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1,0 +2,3 @@',
      '-- x',
      '++ b/pnpm-lock.yaml',
      `+${'ab'.repeat(32)}`,
    ].join('\n');
    const r = exec(['history'], { git: gitFor({ patch }) });
    expect(r.code).toBe(1);
    expect(r.err).toContain('HEX_LONG abc1234');
  });

  test('a secret in an added line is attributed to the commit', () => {
    const patch = `${MARK}abc1234\n${addFile('src/a.ts', [`k=${pubKey}`])}`;
    const r = exec(['history'], { git: gitFor({ patch }) });
    expect(r.err).toContain('KEY_PUBLIC_PRIVATE abc1234');
  });
});

describe('run: dist', () => {
  let tmp;
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-dist-'));
  });
  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const runReal = (argv, env = {}) => {
    const stdout = sink();
    const stderr = sink();
    const code = run(argv, { env: { FORBIDDEN_TERMS: TERM, ...env }, cwd: tmp, stdout, stderr });
    return { code, out: stdout.out, err: stderr.out };
  };

  test('no dist directories exits 0; a missing explicit dir exits 2', () => {
    expect(runReal(['dist']).out).toContain('no dist directories');
    expect(runReal(['dist']).code).toBe(0);
    fs.mkdirSync(path.join(tmp, 'apps', 'web'), { recursive: true });
    expect(runReal(['dist']).code).toBe(0);
    expect(runReal(['dist', 'apps/none/dist']).code).toBe(2);
  });

  test('scans default apps/*/dist text files and finds a long hex run', () => {
    const dist = path.join(tmp, 'apps', 'web', 'dist', 'assets');
    fs.mkdirSync(dist, { recursive: true });
    fs.writeFileSync(path.join(dist, 'a.js'), `const h="${'e1'.repeat(16)}";`);
    fs.writeFileSync(path.join(dist, 'img.png'), `${hex40}`);
    expect(runReal(['dist']).code).toBe(0);
    fs.writeFileSync(path.join(dist, 'b.js'), `const h="${hex40}";`);
    const r = runReal(['dist']);
    expect(r.code).toBe(1);
    expect(r.err).toContain('HEX_LONG apps/web/dist/assets/b.js:1');
  });

  test('scans explicitly named directories', () => {
    fs.mkdirSync(path.join(tmp, 'out'));
    fs.writeFileSync(path.join(tmp, 'out', 'x.html'), `<p>${TERM}</p>`);
    const r = runReal(['dist', 'out']);
    expect(r.code).toBe(1);
    expect(r.err).not.toContain(TERM);
  });
});

describe('run: ci', () => {
  const git = () => '';
  test('clean ci run passes', () => {
    const r = exec(['ci', '--require-terms'], {
      git,
      env: { GUARD_HEAD_REF: 'feat/guards', GUARD_PR_TITLE: 'feat: ok', GUARD_PR_BODY: 'body' },
    });
    expect(r.code).toBe(0);
  });

  test('bad head ref, title and body are reported without the term', () => {
    const env = {
      GUARD_HEAD_REF: `Feat/${TERM}`,
      GUARD_PR_TITLE: `t ${TERM}`,
      GUARD_PR_BODY: `b ${TERM}`,
    };
    const r = exec(['ci'], { git, env });
    expect(r.code).toBe(1);
    expect(r.err).toContain('BRANCH_CONVENTION');
    expect(r.err).toContain('pr-title');
    expect(r.err).toContain('pr-body');
    expect(r.all).not.toContain(TERM);
  });

  test('works without optional PR variables', () => {
    expect(exec(['ci'], { git }).code).toBe(0);
  });
});

describe('end to end in a temp git repo', () => {
  let repo;
  const git = (...args) =>
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], {
      cwd: repo,
      encoding: 'utf8',
    });
  const guard = (...args) =>
    spawnSync('node', [GUARD, ...args], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, FORBIDDEN_TERMS: TERM, GITHUB_ACTIONS: '' },
    });

  beforeEach(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-e2e-'));
    git('init', '-q');
  });
  afterEach(() => {
    fs.rmSync(repo, { recursive: true, force: true });
  });

  test('a staged file containing the term is rejected', () => {
    fs.writeFileSync(path.join(repo, 'a.txt'), `hello ${TERM}\n`);
    git('add', 'a.txt');
    const r = guard('staged');
    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).not.toContain(TERM);
  });

  test('a clean staged file passes', () => {
    fs.writeFileSync(path.join(repo, 'a.txt'), 'hello\n');
    git('add', 'a.txt');
    expect(guard('staged').status).toBe(0);
  });

  test('a branch named with the term is rejected', () => {
    fs.writeFileSync(path.join(repo, 'a.txt'), 'hello\n');
    git('add', 'a.txt');
    git('commit', '-q', '-m', 'chore: init');
    git('checkout', '-q', '-b', `feat/${TERM}-x`);
    const r = guard('branch');
    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).not.toContain(TERM);
  });
});

describe('git resolution', () => {
  const { resolveGit, defaultGit } = require('../guard.cjs');

  it('resolves git from fixed directories only', () => {
    expect(resolveGit((c) => c === '/usr/bin/git')).toBe('/usr/bin/git');
    expect(resolveGit((c) => c === 'C:\\Program Files\\Git\\cmd\\git.exe')).toBe(
      'C:\\Program Files\\Git\\cmd\\git.exe',
    );
  });

  it('throws when git is not in a fixed directory', () => {
    expect(() => resolveGit(() => false)).toThrow('git executable not found');
  });

  it('runs git through the resolved absolute path and reports failures', () => {
    const real = resolveGit();
    const git = defaultGit(process.cwd(), real);
    expect(String(git(['--version']))).toContain('git version');
    expect(() => git(['definitely-not-a-command'])).toThrow('git definitely-not-a-command failed');
  });
});
