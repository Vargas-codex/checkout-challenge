'use strict';
const core = require('../guard-core.cjs');

// Synthetic term and secret-shaped fixtures are built at runtime so the tracked tree
// never contains one (the guard scans its own repo).
const TERM = ['qzx', 'guard', 'proof'].join('');
const rules = core.buildTermRules([TERM]);
const pubKey = 'pu' + 'b_' + 'stagtest_' + 'a1'.repeat(10);
const prvKey = 'pr' + 'v_' + 'prodenv_' + 'b2'.repeat(10);
const eventsKey = 'stagtest' + '_' + 'events' + '_' + 'c3'.repeat(8);
const integrityKey = 'stagtest' + '_' + 'integrity' + '_' + 'd4'.repeat(8);
const awsKey = 'AK' + 'IA' + 'ABCDEFGHIJKLMNOP';
const pemLine = '-----BEGIN ' + 'RSA PRIV' + 'ATE KEY-----';
const sha40 = 'ab'.repeat(20);
const hex32 = 'cd'.repeat(16);
const hex64 = 'ef'.repeat(32);

const ids = (hits) => hits.map((h) => h.rule);

describe('parseTerms', () => {
  test('handles CRLF, comments, commas and case-insensitive duplicates', () => {
    const text = `# comment\r\nAlpha Beta\r\n\r\nalpha beta, Gamma\n  delta  \n`;
    expect(core.parseTerms(text)).toEqual(['Alpha Beta', 'Gamma', 'delta']);
  });

  test('returns an empty list for empty input', () => {
    expect(core.parseTerms('')).toEqual([]);
    expect(core.parseTerms(undefined)).toEqual([]);
  });
});

describe('loadTerms', () => {
  const readFile = () => 'from-file\n';

  test('env wins over file', () => {
    const r = core.loadTerms({ env: { FORBIDDEN_TERMS: 'one\ntwo' }, readFile, cwd: '.' });
    expect(r).toEqual({ terms: ['one', 'two'], source: 'env' });
  });

  test('falls back to the file, then to none', () => {
    expect(core.loadTerms({ env: {}, readFile, cwd: '.' })).toEqual({
      terms: ['from-file'],
      source: 'file',
    });
    const boom = () => {
      throw new Error('ENOENT');
    };
    expect(core.loadTerms({ env: { FORBIDDEN_TERMS: '  ' }, readFile: boom, cwd: '.' })).toEqual({
      terms: [],
      source: 'none',
    });
    expect(core.loadTerms({ readFile: () => undefined, cwd: '.' }).source).toBe('none');
  });
});

describe('buildTermRules', () => {
  test('matches case-insensitively with flexible separators', () => {
    const r = core.buildTermRules(['foo bar']);
    for (const s of ['FOO BAR', 'foo-bar', 'foo_bar', 'foo.bar', 'foobar']) {
      expect(r[0].re.test(s)).toBe(true);
    }
    expect(r[0].id).toBe('TERM#0');
  });

  test('escapes metacharacters and skips terms without word parts', () => {
    const r = core.buildTermRules(['a+b', '...', 'c']);
    expect(r.map((x) => x.id)).toEqual(['TERM#0', 'TERM#2']);
    expect(r[0].re.test('a+b')).toBe(true);
    expect(r[0].re.test('aab')).toBe(false);
  });

  test('a bracket-obfuscated spelling does not match', () => {
    const obfuscated = TERM.slice(0, 3) + '[' + TERM[3] + ']' + TERM.slice(4);
    expect(rules[0].re.test(obfuscated)).toBe(false);
    expect(core.scanText(obfuscated, 'a.txt', { termRules: rules })).toEqual([]);
  });
});

describe('scanText secret rules', () => {
  const scan = (text, file = 'src/a.ts', mode = 'tree') =>
    core.scanText(text, file, { termRules: [], mode });

  test('KEY_PUBLIC_PRIVATE positive and negative', () => {
    expect(ids(scan(`k=${pubKey}`))).toContain('KEY_PUBLIC_PRIVATE');
    expect(ids(scan(`k=${prvKey}`))).toContain('KEY_PUBLIC_PRIVATE');
    expect(scan('k=pu' + 'b_stagtest_xxx')).toEqual([]);
    expect(scan('k=pu' + 'b_stagtest_' + 'a'.repeat(20))).toEqual([]);
  });

  test('KEY_EVENTS_INTEGRITY positive and negative', () => {
    expect(ids(scan(eventsKey))).toContain('KEY_EVENTS_INTEGRITY');
    expect(ids(scan(integrityKey))).toContain('KEY_EVENTS_INTEGRITY');
    expect(scan('stagtest' + '_events_xxx')).toEqual([]);
  });

  test('AWS_ACCESS_KEY positive and negative', () => {
    expect(ids(scan(awsKey))).toEqual(['AWS_ACCESS_KEY']);
    expect(scan('AK' + 'IA' + 'SHORT')).toEqual([]);
  });

  test('PRIVATE_KEY_BLOCK positive and negative', () => {
    expect(ids(scan(pemLine))).toEqual(['PRIVATE_KEY_BLOCK']);
    expect(scan('-----BEGIN CERTIFICATE-----')).toEqual([]);
  });

  test('HEX_LONG: 32 in tree, 40 in dist', () => {
    expect(ids(scan(hex32))).toEqual(['HEX_LONG']);
    expect(scan(hex32, 'apps/web/dist/a.js', 'dist')).toEqual([]);
    expect(ids(scan(sha40, 'apps/web/dist/a.js', 'dist'))).toEqual(['HEX_LONG']);
    expect(scan('abc123')).toEqual([]);
  });

  test('git SHA exemption applies to markdown and commit text only', () => {
    expect(scan(sha40, '.planning/phases/x/01-01-SUMMARY.md')).toEqual([]);
    expect(scan(sha40, 'docs/a.md')).toEqual([]);
    expect(scan(sha40, 'message', 'text')).toEqual([]);
    expect(ids(scan(sha40, 'src/a.ts'))).toEqual(['HEX_LONG']);
    expect(ids(scan(hex32, 'docs/a.md'))).toEqual(['HEX_LONG']);
    expect(ids(scan(hex64, 'docs/a.md'))).toEqual(['HEX_LONG']);
    expect(ids(scan(sha40.toUpperCase(), 'docs/a.md'))).toEqual(['HEX_LONG']);
    expect(scan(sha40, 'src/a.ts', 'tree')).not.toEqual([]);
    expect(
      core.scanText(sha40, 'src/a.ts', { termRules: [], mode: 'tree', gitShaExempt: true }),
    ).toEqual([]);
  });

  test('allowlist is by exact path and rule', () => {
    expect(scan(hex64, 'pnpm-lock.yaml')).toEqual([]);
    expect(scan(hex64, '.\\pnpm-lock.yaml')).toEqual([]);
    expect(ids(scan(hex64, 'other/pnpm-lock.yaml'))).toEqual(['HEX_LONG']);
    expect(scan(`uses: a/b@${sha40}`, '.github/workflows/ci.yml')).toEqual([]);
    expect(ids(scan(`uses: a/b@${sha40}`, '.github/workflows/other.yml'))).toEqual(['HEX_LONG']);
    expect(ids(scan(pubKey, 'pnpm-lock.yaml'))).toContain('KEY_PUBLIC_PRIVATE');
  });

  test('.env.example is not allowlisted: real-shaped keys are reported there', () => {
    for (const file of ['.env.example', '.\\.env.example']) {
      expect(ids(scan(`PAYMENT_PUBLIC_KEY=${pubKey}`, file))).toContain('KEY_PUBLIC_PRIVATE');
      expect(ids(scan(`PAYMENT_PRIVATE_KEY=${prvKey}`, file))).toContain('KEY_PUBLIC_PRIVATE');
      expect(ids(scan(`PAYMENT_EVENTS_KEY=${eventsKey}`, file))).toContain('KEY_EVENTS_INTEGRITY');
      expect(ids(scan(`X=${integrityKey}`, file))).toContain('KEY_EVENTS_INTEGRITY');
      expect(ids(scan(awsKey, file))).toEqual(['AWS_ACCESS_KEY']);
    }
    // Digit-free placeholders never match.
    expect(scan('k=pu' + 'b_stagtest_xxx', '.env.example')).toEqual([]);
    expect(scan('k=stagtest' + '_events_xxx', '.env.example')).toEqual([]);
  });

  test('terms are reported with 1-based lines and are never allowlisted', () => {
    const hits = core.scanText(`ok\r\nhas ${TERM.toUpperCase()}`, '.env.example', {
      termRules: rules,
    });
    expect(hits).toEqual([{ rule: 'TERM#0', file: '.env.example', line: 2 }]);
  });

  test('label replaces the file in reported hits', () => {
    const hits = core.scanText(hex32, 'src/a.ts', { termRules: [], label: 'abc1234' });
    expect(hits[0].file).toBe('abc1234');
  });
});

describe('isBinary', () => {
  test('detects NUL in the first 8000 bytes', () => {
    expect(core.isBinary(Buffer.from([65, 0, 66]))).toBe(true);
    expect(core.isBinary(Buffer.from('plain text'))).toBe(false);
    expect(core.isBinary(Buffer.concat([Buffer.alloc(8001, 65), Buffer.from([0])]))).toBe(false);
  });
});

describe('decodeText', () => {
  const sample = `k=${pubKey}\r\nhas ${TERM}`;
  const le = Buffer.from(sample, 'utf16le');
  const be = Buffer.from(le).swap16();
  const bomLe = Buffer.concat([Buffer.from([0xff, 0xfe]), le]);
  const bomBe = Buffer.concat([Buffer.from([0xfe, 0xff]), be]);

  test('plain UTF-8 is returned as is', () => {
    expect(core.decodeText(Buffer.from(sample), 'a.txt')).toBe(sample);
    expect(core.decodeText(Buffer.alloc(0))).toBe('');
  });

  test('UTF-16 with a BOM is decoded (LE and BE), BOM dropped', () => {
    expect(core.decodeText(bomLe, 'notes.txt')).toBe(sample);
    expect(core.decodeText(bomBe, 'notes.txt')).toBe(sample);
  });

  test('UTF-16 without a BOM is detected from the NUL parity', () => {
    expect(core.decodeText(le, 'notes.txt')).toBe(sample);
    expect(core.decodeText(be, 'notes.txt')).toBe(sample);
    // An odd trailing byte is ignored.
    expect(core.decodeText(Buffer.concat([le, Buffer.from([0x41])]), 'n.txt')).toBe(sample);
  });

  test('UTF-16 content is scanned even under a binary extension', () => {
    expect(core.decodeText(bomLe, 'x.png')).toBe(sample);
  });

  test('known binary formats are skipped; any other NUL file is scanned without NULs', () => {
    const mixed = Buffer.concat([
      Buffer.from(`a${TERM}`),
      Buffer.from([0, 0, 0]),
      Buffer.from('b'),
    ]);
    expect(core.decodeText(mixed, 'img/x.PNG')).toBeNull();
    expect(core.decodeText(mixed, 'font.woff2')).toBeNull();
    expect(core.decodeText(mixed, 'notes.txt')).toBe(`a${TERM}b`);
    expect(core.decodeText(mixed)).toBe(`a${TERM}b`);
    const oneNul = Buffer.concat([Buffer.from(TERM.slice(0, 4)), Buffer.from([0])]);
    const hidden = Buffer.concat([oneNul, Buffer.from(TERM.slice(4))]);
    expect(core.scanText(core.decodeText(hidden, 'a.md'), 'a.md', { termRules: rules })).toEqual([
      { rule: 'TERM#0', file: 'a.md', line: 1 },
    ]);
  });

  test('isKnownBinaryPath matches by extension only', () => {
    expect(core.isKnownBinaryPath('apps\\web\\logo.avif')).toBe(true);
    expect(core.isKnownBinaryPath('notes.txt')).toBe(false);
    expect(core.isKnownBinaryPath('png')).toBe(false);
  });
});

describe('checkBranchName', () => {
  test('accepts conventional names', () => {
    for (const n of ['main', 'feat/guards', 'docs/phase-01-context']) {
      expect(core.checkBranchName(n, rules)).toEqual([]);
    }
  });

  test('rejects bad names and names with a term', () => {
    for (const n of ['Feature/x', 'gsd/x', 'feat/']) {
      expect(ids(core.checkBranchName(n, rules))).toEqual(['BRANCH_CONVENTION']);
    }
    const withTerm = core.checkBranchName(`feat/${TERM}-x`, rules);
    expect(ids(withTerm)).toEqual(['TERM#0']);
  });
});

describe('parsePrePushStdin', () => {
  const zero = '0'.repeat(40);
  test('skips deletions and tags, returns local and remote names', () => {
    const text = [
      `refs/heads/feat/a ${sha40} refs/heads/feat/b ${zero}`,
      `(delete) ${zero} refs/heads/feat/gone ${sha40}`,
      `refs/tags/v1 ${sha40} refs/tags/v1 ${zero}`,
      'garbage',
      '',
    ].join('\n');
    expect(core.parsePrePushStdin(text)).toEqual(['feat/a', 'feat/b']);
    expect(core.parsePrePushStdin(undefined)).toEqual([]);
  });

  test('parsePrePushUpdates keeps every non-deleting update with both shas', () => {
    const text = [
      `refs/heads/feat/a ${sha40} refs/heads/feat/a ${zero}`,
      `(delete) ${zero} refs/heads/feat/gone ${sha40}`,
      `refs/tags/v1 ${sha40} refs/tags/v1 ${hex64.slice(0, 40)}`,
    ].join('\r\n');
    expect(core.parsePrePushUpdates(text)).toEqual([
      {
        localRef: 'refs/heads/feat/a',
        localSha: sha40,
        remoteRef: 'refs/heads/feat/a',
        remoteSha: zero,
      },
      {
        localRef: 'refs/tags/v1',
        localSha: sha40,
        remoteRef: 'refs/tags/v1',
        remoteSha: hex64.slice(0, 40),
      },
    ]);
    expect(core.isZeroSha(zero)).toBe(true);
    expect(core.isZeroSha(sha40)).toBe(false);
  });
});

describe('checkPushTargets', () => {
  const update = (remoteRef) => ({
    localRef: 'refs/heads/x',
    localSha: sha40,
    remoteRef,
    remoteSha: sha40,
  });

  test('flags a push whose remote ref is main unless explicitly allowed', () => {
    const updates = [
      update('refs/heads/main'),
      update('refs/heads/feat/a'),
      update('refs/heads/mainline'),
    ];
    expect(core.checkPushTargets(updates, false)).toEqual([
      { rule: 'PUSH_TO_MAIN', file: 'main', line: 0 },
    ]);
    expect(core.checkPushTargets(updates, true)).toEqual([]);
    expect(core.checkPushTargets([update('refs/heads/feat/a')], false)).toEqual([]);
  });
});

describe('addedLinesFromPatch', () => {
  test('tracks the current file and ignores removals and deleted files', () => {
    const patch = [
      'diff --git a/x.txt b/x.txt',
      '--- a/x.txt',
      '+++ b/x.txt',
      '@@ -1 +1 @@',
      '-old',
      '+new',
      '+++not a header',
      'diff --git a/gone.txt b/gone.txt',
      '--- a/gone.txt',
      '+++ /dev/null',
      '@@ -1 +0,0 @@',
      '-bye',
      'diff --git a/dir/y.txt b/dir/y.txt',
      '--- /dev/null',
      '+++ b/dir/y.txt',
      '@@ -0,0 +1 @@',
      '+added',
    ].join('\n');
    expect(core.addedLinesFromPatch(patch)).toEqual([
      { file: 'x.txt', text: 'new' },
      { file: 'x.txt', text: '++not a header' },
      { file: 'dir/y.txt', text: 'added' },
    ]);
    expect(core.addedLinesFromPatch(undefined)).toEqual([]);
  });

  test('header-shaped content inside a hunk does not switch the file', () => {
    const patch = [
      'diff --git a/src/a.ts b/src/a.ts',
      '--- a/src/a.ts',
      '+++ b/src/a.ts',
      '@@ -1 +1,3 @@',
      '-- x',
      '++ b/pnpm-lock.yaml',
      '+secret',
    ].join('\n');
    expect(core.addedLinesFromPatch(patch)).toEqual([
      { file: 'src/a.ts', text: '+ b/pnpm-lock.yaml' },
      { file: 'src/a.ts', text: 'secret' },
    ]);
  });

  test('lines before any hunk are headers; added lines of a deleted file stay attributed', () => {
    const patch = ['--- /dev/null', '+++ b/a.txt', '+not content', '@@ -0,0 +1 @@', '+x'].join(
      '\n',
    );
    expect(core.addedLinesFromPatch(patch)).toEqual([{ file: 'a.txt', text: 'x' }]);
    const weird = ['diff --git a/g b/g', '+++ /dev/null', '@@ -1 +1 @@', '+y'].join('\n');
    expect(core.addedLinesFromPatch(weird)).toEqual([{ file: '/dev/null', text: 'y' }]);
  });
});

describe('parseNameLog', () => {
  test('splits commits and NUL-separated paths', () => {
    const log = '\x01abc1234\0\na b.txt\0dir/c.ts\0\x01def5678\0\r\nx\0\x01eee\0';
    expect(core.parseNameLog(log)).toEqual([
      { sha: 'abc1234', files: ['a b.txt', 'dir/c.ts'] },
      { sha: 'def5678', files: ['x'] },
      { sha: 'eee', files: [] },
    ]);
    expect(core.parseNameLog(undefined)).toEqual([]);
  });
});

describe('redaction', () => {
  test('redact, formatHit and hits never expose the term', () => {
    const text = `a ${TERM} b ${TERM.toUpperCase()}`;
    expect(core.redact(text, rules)).toBe('a *** b ***');
    expect(core.redact(text, undefined)).toBe(text);
    const hits = core.scanText(text, `dir/${TERM}.txt`, { termRules: rules });
    const out = hits.map((h) => core.formatHit(h, rules));
    expect(out).toEqual(['TERM#0 dir/***.txt:1']);
    const branch = core.checkBranchName(`Feat/${TERM}`, rules).map((h) => core.formatHit(h, rules));
    expect(branch).toEqual(['TERM#0 Feat/***:1', 'BRANCH_CONVENTION Feat/***']);
    const all = JSON.stringify([out, branch]).toLowerCase();
    expect(all).not.toContain(TERM);
  });
});

describe('maskCommands', () => {
  test('emits one add-mask line per term', () => {
    expect(core.maskCommands(['a', 'b'])).toEqual(['::add-mask::a', '::add-mask::b']);
  });
});
