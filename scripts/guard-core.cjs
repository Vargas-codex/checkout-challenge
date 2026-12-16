'use strict';
// Pure guard rules (D-07): zero dependencies, no I/O except through injected functions.
// This file must hold no forbidden term and no literal secret. Every regex whose own
// source could match itself is assembled from parts at load time.

const path = require('node:path');

const TERMS_FILE = '.guard-terms';
const BRANCH_RE =
  /^(feat|fix|docs|chore|refactor|test|ci|build|perf|style|revert)\/[a-z0-9][a-z0-9._-]*$/;
const GIT_SHA_RE = /^[0-9a-f]{40}$/;

function parseTerms(text) {
  const seen = new Set();
  const out = [];
  for (const raw of String(text || '').split(/\r?\n|,/)) {
    const term = raw.trim();
    if (!term || term.startsWith('#')) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(term);
  }
  return out;
}

function loadTerms({ env, readFile, cwd }) {
  const fromEnv = parseTerms(env?.FORBIDDEN_TERMS || '');
  if (fromEnv.length > 0) return { terms: fromEnv, source: 'env' };
  let content;
  try {
    content = readFile(path.join(cwd, TERMS_FILE));
  } catch {
    content = undefined;
  }
  const fromFile = parseTerms(content);
  if (fromFile.length > 0) return { terms: fromFile, source: 'file' };
  return { terms: [], source: 'none' };
}

function escapeRegex(part) {
  return part.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

function buildTermRules(terms) {
  const rules = [];
  terms.forEach((term, index) => {
    const parts = term.split(/[\s._-]+/).filter(Boolean);
    if (parts.length === 0) return;
    const source = parts.map(escapeRegex).join(String.raw`[\s._-]*`);
    rules.push({ id: `TERM#${index}`, re: new RegExp(source, 'i') });
  });
  return rules;
}

// --- secret rules (D-09): generic, data only -------------------------------------------
const HAS_DIGIT = String.raw`(?=[A-Za-z0-9]*\d)`;
const HAS_LETTER = '(?=[A-Za-z0-9]*[A-Za-z])';

const SECRET_RULES = [
  {
    id: 'KEY_PUBLIC_PRIVATE',
    re: new RegExp(
      [
        String.raw`\b(?:pu`,
        'b|pr',
        'v)_[a-z]+_',
        HAS_DIGIT,
        HAS_LETTER,
        String.raw`[A-Za-z0-9]{16,}\b`,
      ].join(''),
    ),
  },
  {
    id: 'KEY_EVENTS_INTEGRITY',
    re: new RegExp(
      [
        String.raw`\b[a-z]+_(?:eve`,
        'nts|integ',
        'rity)_',
        HAS_DIGIT,
        String.raw`[A-Za-z0-9]{12,}\b`,
      ].join(''),
    ),
  },
  {
    id: 'AWS_ACCESS_KEY',
    re: new RegExp(String.raw`\b(?:AK` + 'IA|AS' + String.raw`IA)[0-9A-Z]{16}\b`),
  },
  { id: 'PRIVATE_KEY_BLOCK', re: new RegExp('-----BEGIN [A-Z ]*PRIV' + 'ATE KEY-----') },
  {
    id: 'HEX_LONG',
    re: /\b[0-9a-fA-F]{32,}\b/g,
    reDist: /\b[0-9a-fA-F]{40,}\b/g,
    sha: true,
  },
];

// Exact-path entries only, never directories. Terms are never allowlisted.
// `.env.example` is deliberately NOT allowlisted: its placeholders are digit-free so the
// key rules never match them, and a real key pasted there must still be caught.
const ALLOWLIST = [
  // The lockfile holds integrity hashes.
  { path: 'pnpm-lock.yaml', rules: ['HEX_LONG'] },
  // Workflow actions are pinned to full 40-char commit shas (required by the CI policy).
  { path: '.github/workflows/ci.yml', rules: ['HEX_LONG'] },
];

function normalizePath(file) {
  return String(file).replaceAll('\\', '/').replace(/^\.\//, '');
}

function isAllowed(file, ruleId) {
  const norm = normalizePath(file);
  return ALLOWLIST.some((entry) => entry.path === norm && entry.rules.includes(ruleId));
}

function hexHits(line, rule, mode, gitShaExempt) {
  const re = mode === 'dist' ? rule.reDist : rule.re;
  const matches = line.match(re) || [];
  return matches.some((m) => !(gitShaExempt && GIT_SHA_RE.test(m)));
}

function scanTerms(text, label, termRules) {
  const hits = [];
  String(text)
    .split(/\r?\n/)
    .forEach((line, i) => {
      for (const rule of termRules || []) {
        if (rule.re.test(line)) hits.push({ rule: rule.id, file: label, line: i + 1 });
      }
    });
  return hits;
}

function scanText(text, file, opts = {}) {
  const { termRules = [], mode = 'tree', label } = opts;
  const gitShaExempt =
    opts.gitShaExempt !== undefined ? opts.gitShaExempt : mode === 'text' || /\.md$/i.test(file);
  const shown = label !== undefined ? label : file;
  const hits = scanTerms(text, shown, termRules);
  String(text)
    .split(/\r?\n/)
    .forEach((line, i) => {
      for (const rule of SECRET_RULES) {
        if (isAllowed(file, rule.id)) continue;
        const found = rule.sha ? hexHits(line, rule, mode, gitShaExempt) : rule.re.test(line);
        if (found) hits.push({ rule: rule.id, file: shown, line: i + 1 });
      }
    });
  return hits;
}

const SNIFF_BYTES = 8000;
const BOM = String.fromCodePoint(0xfeff);
// Real binary formats: the only files whose content is never scanned.
const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.pdf',
  '.zip',
  '.gz',
]);

function isBinary(buffer) {
  return buffer.subarray(0, SNIFF_BYTES).includes(0);
}

function isKnownBinaryPath(file) {
  return BINARY_EXTENSIONS.has(path.extname(normalizePath(file)).toLowerCase());
}

// 'le' / 'be' when the buffer looks like UTF-16 (BOM, or NULs on one byte parity only).
function utf16Order(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return 'le';
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return 'be';
  const head = buffer.subarray(0, SNIFF_BYTES);
  let even = 0;
  let odd = 0;
  head.forEach((byte, i) => {
    if (byte !== 0) return;
    if (i % 2 === 0) even += 1;
    else odd += 1;
  });
  // At least half of the code units must carry a NUL byte (mostly Latin text).
  const minimum = Math.max(1, Math.floor(head.length / 4));
  if (even === 0 && odd >= minimum) return 'le';
  if (odd === 0 && even >= minimum) return 'be';
  return null;
}

function decodeUtf16(buffer, order) {
  const even = buffer.subarray(0, buffer.length - (buffer.length % 2));
  const le = order === 'le' ? even : Buffer.from(even).swap16();
  const decoded = le.toString('utf16le');
  return decoded.startsWith(BOM) ? decoded.slice(1) : decoded;
}

// Text to scan, or null for a known binary format. UTF-16 is decoded; any other file with a
// NUL byte is scanned with the NULs removed, so a stray NUL cannot hide content.
function decodeText(buffer, file = '') {
  const order = utf16Order(buffer);
  if (order !== null) return decodeUtf16(buffer, order);
  if (!isBinary(buffer)) return buffer.toString('utf8');
  if (isKnownBinaryPath(file)) return null;
  return buffer.toString('utf8').replaceAll('\0', '');
}

function checkBranchName(name, termRules) {
  const hits = scanTerms(name, name, termRules);
  if (name !== 'main' && !BRANCH_RE.test(name)) {
    hits.push({ rule: 'BRANCH_CONVENTION', file: name, line: 0 });
  }
  return hits;
}

function isZeroSha(sha) {
  return /^0+$/.test(String(sha));
}

// pre-push stdin: "<local ref> <local sha> <remote ref> <remote sha>" per line; deletions skipped.
function parsePrePushUpdates(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const fields = raw.trim().split(/\s+/);
    if (fields.length < 4) continue;
    const [localRef, localSha, remoteRef, remoteSha] = fields;
    if (isZeroSha(localSha)) continue;
    out.push({ localRef, localSha, remoteRef, remoteSha });
  }
  return out;
}

function branchNamesFromUpdates(updates) {
  const names = new Set();
  const prefix = 'refs/heads/';
  for (const { localRef, remoteRef } of updates) {
    if (localRef.startsWith(prefix)) names.add(localRef.slice(prefix.length));
    if (remoteRef.startsWith(prefix)) names.add(remoteRef.slice(prefix.length));
  }
  return [...names];
}

// Branch + PR per feature: main only changes through merged pull requests.
const PROTECTED_REF = 'refs/heads/main';

function checkPushTargets(updates, allowMain) {
  if (allowMain) return [];
  return updates
    .filter((update) => update.remoteRef === PROTECTED_REF)
    .map(() => ({ rule: 'PUSH_TO_MAIN', file: 'main', line: 0 }));
}

function parsePrePushStdin(text) {
  return branchNamesFromUpdates(parsePrePushUpdates(text));
}

// Added lines per file. File headers are read only between a `diff --git` line and the
// first hunk, so added content shaped like a header cannot relabel the lines after it.
function addedLinesFromPatch(patchText) {
  const out = [];
  let file = null;
  let inHeader = true;
  for (const line of String(patchText || '').split(/\r?\n/)) {
    if (line.startsWith('diff --git ')) {
      inHeader = true;
      file = null;
    } else if (inHeader) {
      if (line.startsWith('@@')) inHeader = false;
      else if (line.startsWith('+++ ')) {
        file = line === '+++ /dev/null' ? null : line.replace(/^\+\+\+ b\//, '');
      }
    } else if (line.startsWith('+')) {
      out.push({ file: file ?? '/dev/null', text: line.slice(1) });
    }
  }
  return out;
}

// Output of `git log -z --name-only --format=%x01%h`: every path each commit touched.
function parseNameLog(logText) {
  return String(logText || '')
    .split('\x01')
    .filter(Boolean)
    .map((chunk) => {
      const [sha, ...rest] = chunk.split('\0');
      const files = rest.map((f) => f.replace(/^\r?\n/, '')).filter(Boolean);
      return { sha: sha.trim(), files };
    });
}

function redact(text, termRules) {
  let out = String(text);
  for (const rule of termRules || []) {
    out = out.replace(new RegExp(rule.re.source, 'gi'), '***');
  }
  return out;
}

function formatHit(hit, termRules) {
  const where = hit.line > 0 ? `:${hit.line}` : '';
  return `${hit.rule} ${redact(hit.file, termRules)}${where}`;
}

function maskCommands(terms) {
  return terms.map((term) => `::add-mask::${term}`);
}

module.exports = {
  parseTerms,
  loadTerms,
  buildTermRules,
  SECRET_RULES,
  ALLOWLIST,
  scanText,
  isBinary,
  isKnownBinaryPath,
  decodeText,
  checkBranchName,
  isZeroSha,
  parsePrePushUpdates,
  branchNamesFromUpdates,
  checkPushTargets,
  parsePrePushStdin,
  addedLinesFromPatch,
  parseNameLog,
  redact,
  formatHit,
  maskCommands,
};
