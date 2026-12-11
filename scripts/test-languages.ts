// Runs every direction between the five languages (20 pairs) with real model
// calls and writes the results to docs/test-runs/<date>.md, so the README's
// language claim is backed by a file anyone can read.
//
//   pnpm test:languages
//
// Each pair: the first sample line in the other person's language is
// translated into yours, with two replies. Checks: a translation came back,
// and exactly two replies parsed, each with both languages.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { LANGUAGES, Translator, type Lang } from '../src/translate.ts';

const ROOT = resolve(import.meta.dirname, '..');
loadEnv({ path: resolve(ROOT, '.env'), quiet: true });
const key = process.env.ANTHROPIC_API_KEY;
if (!key) {
  console.error('ANTHROPIC_API_KEY is not set (.env at the repo root).');
  process.exit(1);
}

const codes = Object.keys(LANGUAGES) as Lang[];
const date = new Date().toISOString().slice(0, 10);
const rows: string[] = [];
const details: string[] = [];
let passed = 0;
let tokensIn = 0;
let tokensOut = 0;
const translationMs: number[] = [];
const doneMs: number[] = [];

for (const them of codes) {
  const line = readFileSync(resolve(ROOT, 'samples', `${them}.txt`), 'utf8').split('\n')[0]?.trim() ?? '';
  for (const me of codes) {
    if (me === them) continue;
    const r = await new Translator(key, me, them).line(line);
    tokensIn += r.tokens.input;
    tokensOut += r.tokens.output;
    translationMs.push(r.timing.translation);
    doneMs.push(r.timing.done);
    // Blanks like [your company] must match in both halves (they are always in the user's language).
    const blanks = (s: string): string => (s.match(/\[[^\]]+\]/g) ?? []).sort().join('|');
    const ok =
      r.translation.length > 0 &&
      r.replies.length === 2 &&
      r.replies.every((x) => x.them && x.me && blanks(x.them) === blanks(x.me));
    if (ok) passed++;
    rows.push(`| ${them} → ${me} | ${ok ? 'pass' : 'FAIL'} | ${(r.timing.translation / 1000).toFixed(2)} | ${(r.timing.done / 1000).toFixed(2)} |`);
    details.push(
      `### ${LANGUAGES[them]} → ${LANGUAGES[me]}\n\n` +
        `- They said: ${line}\n- Translation: ${r.translation}\n` +
        r.replies.map((x, i) => `- Reply ${i + 1}: ${x.them}\n  - means: ${x.me}`).join('\n') +
        '\n',
    );
    process.stdout.write(ok ? '.' : 'F');
  }
}

const range = (xs: number[]): string => `${(Math.min(...xs) / 1000).toFixed(2)} to ${(Math.max(...xs) / 1000).toFixed(2)} s`;
const cost = (tokensIn * 0.1 + tokensOut * 0.5) / 1e6;
const md =
  `# Language test, ${date}\n\n` +
  `Every direction between English, Portuguese (Portugal), Spanish, German and French: 20 pairs, one line each, ` +
  `real calls to Claude Haiku 5.5. Made by \`pnpm test:languages\`.\n\n` +
  `- **Passed:** ${passed} of ${rows.length} (a translation came back, and two replies, each in both languages, ` +
  `with any fill-in blanks identical in both halves)\n` +
  `- **Translation complete after the line was sent:** ${range(translationMs)}\n` +
  `- **Both replies complete:** ${range(doneMs)}\n` +
  `- **Model cost of the whole run:** $${cost.toFixed(4)} (${tokensIn} input and ${tokensOut} output tokens at list prices)\n\n` +
  `Timings are from typed input, so they leave out speech to text.\n\n` +
  `| Direction (they → you) | Result | Translation (s) | Replies done (s) |\n|---|---|---|---|\n${rows.join('\n')}\n\n` +
  `## Outputs\n\n${details.join('\n')}`;
writeFileSync(resolve(ROOT, 'docs', 'test-runs', `${date}.md`), md);
console.log(`\n${passed}/${rows.length} passed. Written to docs/test-runs/${date}.md`);
process.exit(passed === rows.length ? 0 : 1);
