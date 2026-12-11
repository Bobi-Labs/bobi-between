// Bobi Between spike (2026-12-11). Not product code yet.
//
// Flow under test: the other party (User 2) speaks; Bobi Between shows the line in
// User 1's language, then two replies, each in User 2's language with User 1's
// language underneath. Plus "different answers" and "write your own".
//
// Audio mode streams a WAV at real-time pace through the Deepgram
// client (Nova-3, language=multi) and times end of speech -> translation.
// Sim mode injects transcript lines (no STT), for languages there is no test
// voice for; its timing excludes Deepgram.
//
//   pnpm spike --audio clip-en.wav --them en --me pt
//   pnpm spike --sim lines-pt.txt --them pt --me en
//
// Stores nothing: no audio, no transcript, no log file. Prints to the console only.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { config as loadEnv } from 'dotenv';
import { DeepgramClient } from './stt.ts';
import type { TranscriptChunk } from './stt.ts';

loadEnv({ path: resolve(import.meta.dirname, '../.env') });

const LANG: Record<string, string> = { en: 'English', pt: 'Portuguese (European)', es: 'Spanish', fr: 'French', de: 'German' };
const arg = (k: string): string | undefined => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const them = arg('--them') ?? 'en';
const me = arg('--me') ?? 'pt';
const MODEL = 'claude-haiku-5-5'; // fast; thinking off for latency
const anthropicKey = process.env.ANTHROPIC_API_KEY;
if (!anthropicKey) throw new Error('ANTHROPIC_API_KEY is not set (.env)');
const claude = new Anthropic({ apiKey: anthropicKey });

const SYSTEM =
  `You are a live call interpreter. User 1 speaks ${LANG[me]}; the other party speaks ${LANG[them]}.\n` +
  `For the newest line from the other party, output exactly three lines and nothing else:\n` +
  `T: <the line translated into ${LANG[me]}, faithful, natural, nothing added>\n` +
  `1: <a short reply User 1 could say, in ${LANG[them]}> || <the same reply in ${LANG[me]}>\n` +
  `2: <a different short reply, in ${LANG[them]}> || <the same reply in ${LANG[me]}>\n` +
  `Replies are things User 1 can say aloud: short, polite, no invented facts, numbers, dates or commitments; ` +
  `where a fact is needed, the reply asks or offers to confirm.`;

const history: string[] = [];
let usageIn = 0;
let usageOut = 0;

interface Timed { firstTokenMs: number; translationMs: number; doneMs: number; text: string }

async function ask(user: string, t0: number): Promise<Timed> {
  let text = '';
  let firstTokenMs = -1;
  let translationMs = -1;
  const stream = claude.messages.stream({
    model: MODEL,
    max_tokens: 400,
    thinking: { type: 'disabled' },
    system: SYSTEM,
    messages: [{ role: 'user', content: user }],
  });
  stream.on('text', (d) => {
    if (firstTokenMs < 0) firstTokenMs = Date.now() - t0;
    text += d;
    if (translationMs < 0 && /\n1:/.test(text)) translationMs = Date.now() - t0;
  });
  const msg = await stream.finalMessage();
  usageIn += msg.usage.input_tokens;
  usageOut += msg.usage.output_tokens;
  const doneMs = Date.now() - t0;
  if (translationMs < 0) translationMs = doneMs;
  return { firstTokenMs, translationMs, doneMs, text: text.trim() };
}

function context(): string {
  return history.length ? `Conversation so far:\n${history.slice(-6).join('\n')}\n\n` : '';
}

async function translateLine(line: string, speechEndedAt: number, sttLagMs: number | null): Promise<void> {
  const r = await ask(`${context()}Newest line from the other party:\n${line}`, speechEndedAt);
  history.push(`Them: ${line}`);
  const stt = sttLagMs === null ? 'sim (no STT)' : `STT final ${sttLagMs}ms`;
  console.log(`\nTHEM: ${line}\n${r.text}`);
  console.log(`  timing from end of speech: ${stt} | first token ${r.firstTokenMs}ms | translation shown ${r.translationMs}ms | replies done ${r.doneMs}ms`);
}

async function differentAnswers(): Promise<void> {
  const last = history.filter((h) => h.startsWith('Them: ')).at(-1)?.slice(6) ?? '';
  const t0 = Date.now();
  const r = await ask(`${context()}User 1 wants two DIFFERENT replies to the newest line (not like the ones already offered). Newest line:\n${last}`, t0);
  console.log(`\n[Different answers]\n${r.text}\n  done ${r.doneMs}ms`);
}

async function writeYourOwn(own: string): Promise<void> {
  const t0 = Date.now();
  const res = await claude.messages.create({
    model: MODEL,
    max_tokens: 200,
    thinking: { type: 'disabled' },
    system: `Translate User 1's message from ${LANG[me]} into ${LANG[them]} for them to say aloud on a call. Output only the translation.`,
    messages: [{ role: 'user', content: own }],
  });
  usageIn += res.usage.input_tokens;
  usageOut += res.usage.output_tokens;
  const out = res.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('').trim();
  console.log(`\n[Write your own] ${own}\n  -> ${out}  (${Date.now() - t0}ms)`);
}

async function runAudio(path: string): Promise<void> {
  const dgKey = process.env.DEEPGRAM_API_KEY;
  if (!dgKey) throw new Error('DEEPGRAM_API_KEY is not set (.env)');
  const wav = readFileSync(path);
  const pcm = wav.subarray(wav.indexOf('data') + 8); // skip the RIFF header
  const stt = new DeepgramClient(dgKey, 'multi');
  const pending: Promise<void>[] = [];
  let streamStart = 0;
  stt.onError((e) => console.error('[stt]', e.message));
  stt.onTranscript((c: TranscriptChunk) => {
    if (!c.isFinal || !c.text.trim()) return;
    const speechEndedAt = streamStart + c.endMs;
    pending.push(translateLine(c.text.trim(), speechEndedAt, Date.now() - speechEndedAt));
  });
  await stt.start();
  streamStart = Date.now();
  const chunk = 3200; // 100 ms of 16 kHz 16-bit mono
  for (let off = 0; off < pcm.length; off += chunk) {
    stt.send(pcm.subarray(off, off + chunk));
    const due = streamStart + ((off + chunk) / 32) ;
    await new Promise((r) => setTimeout(r, Math.max(0, due - Date.now())));
  }
  await new Promise((r) => setTimeout(r, 2500)); // let the last line finalize
  await stt.stop();
  await Promise.all(pending);
}

async function runSim(path: string): Promise<void> {
  for (const line of readFileSync(path, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)) {
    await translateLine(line, Date.now(), null);
  }
}

// Print only an error's message: SDK error objects can carry request headers,
// and the Deepgram socket error includes the API key.
process.on('unhandledRejection', (e) => {
  console.error('error:', e instanceof Error ? e.message : (e as { message?: string })?.message ?? 'unknown');
  process.exit(1);
});
try {
  const audio = arg('--audio');
  const sim = arg('--sim');
  if (audio) await runAudio(resolve(import.meta.dirname, audio));
  else if (sim) await runSim(resolve(import.meta.dirname, sim));
  else throw new Error('pass --audio <wav> or --sim <lines.txt>');
  await differentAnswers();
  const own = arg('--own');
  if (own) await writeYourOwn(own);
} catch (e) {
  console.error('error:', e instanceof Error ? e.message : (e as { message?: string })?.message ?? 'unknown');
  process.exit(1);
}
// Haiku 5.5: $0.10 / $0.50 per MTok (prompt under 100K), per the models overview.
console.log(`\nHaiku tokens: in ${usageIn}, out ${usageOut} (~$${((usageIn * 0.1 + usageOut * 0.5) / 1e6).toFixed(4)})`);
process.exit(0);
