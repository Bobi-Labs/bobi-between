// Bobi Between, command-line version.
//
//   pnpm start --me pt --them en                 conversation mode: type or paste what they said
//   pnpm start --me en --them de --sim samples/de.txt   play a file of lines
//   pnpm start --me pt --them en --audio clip-en.wav    stream a WAV through Deepgram
//
// Languages: en, pt, es, de, fr. Stores nothing: no audio, no transcript, no log.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { stdin, stdout } from 'node:process';
import { config as loadEnv } from 'dotenv';
import { DeepgramClient } from './stt.ts';
import { LANGUAGES, Translator, isLang, type Lang, type Result } from './translate.ts';

const ROOT = resolve(import.meta.dirname, '..');
loadEnv({ path: resolve(ROOT, '.env'), quiet: true });

const color = (stdout.isTTY || Boolean(process.env.FORCE_COLOR)) && !process.env.NO_COLOR;
const paint = (code: string) => (s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const dim = paint('2');
const bold = paint('1');
const green = paint('32');
const amber = paint('33');

function fail(message: string): never {
  console.error(`bobi-between: ${message}`);
  process.exit(1);
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
}

const langList = Object.entries(LANGUAGES).map(([c, n]) => `${c} (${n})`).join(', ');
const me = arg('--me') ?? 'en';
const them = arg('--them') ?? 'pt';
if (!isLang(me)) fail(`--me ${me} is not supported. Use one of: ${langList}.`);
if (!isLang(them)) fail(`--them ${them} is not supported. Use one of: ${langList}.`);
if (me === them) fail('--me and --them are the same language, so there is nothing to translate.');

const anthropicKey = process.env.ANTHROPIC_API_KEY;
if (!anthropicKey) fail('ANTHROPIC_API_KEY is not set. Put it in a .env file at the repo root (see README).');

const translator = new Translator(anthropicKey, me, them);
let tokensIn = 0;
let tokensOut = 0;

function secs(ms: number): string {
  return `${(ms / 1000).toFixed(2)}s`;
}

function show(r: Result, heard: string | null, sttMs: number | null): void {
  tokensIn += r.tokens.input;
  tokensOut += r.tokens.output;
  if (heard !== null) console.log(`\n${dim(`${LANGUAGES[them as Lang]}:`)} ${heard}`);
  if (heard === null) console.log(`\n${dim('Different answers:')}`);
  else if (r.translation) console.log(`${bold(`${LANGUAGES[me as Lang]}:`)} ${bold(r.translation)}`);
  if (r.dropped > 0) {
    console.log(dim(`  (${r.dropped === 1 ? 'one reply was' : `${r.dropped} replies were`} left out: its two languages didn't say the same thing. d gives new ones.)`));
  }
  if (r.replies.length === 0 && r.dropped === 0) {
    console.log(amber('(Could not read the replies. Raw output below.)'));
    console.log(r.raw);
  }
  r.replies.forEach((rep, i) => {
    console.log(`  ${green(String(i + 1))}  ${green('say:')} ${rep.them}`);
    console.log(`     ${dim('means:')} ${dim(rep.me)}`);
  });
  const stt = sttMs === null ? '' : `speech to text ${secs(sttMs)} · `;
  const tr = heard === null ? '' : `translation ${secs(r.timing.translation)} · `;
  console.log(dim(`  ${stt}${tr}replies ${secs(r.timing.done)}`));
}

async function conversation(): Promise<void> {
  console.log(dim('Type or paste what they said. Commands: d = different answers, w <text> = write your own, q = quit.'));
  const rl = createInterface({ input: stdin, output: stdout, prompt: `\n${dim('they said ›')} ` });
  rl.on('SIGINT', () => { rl.close(); });
  let open = true;
  rl.on('close', () => { open = false; });
  const prompt = (): void => { if (open) rl.prompt(); };
  try {
    prompt();
    // The line iterator queues input, so pasted or piped lines wait their turn instead of being lost.
    for await (const raw of rl) {
      const input = raw.trim();
      if (input === 'q') break;
      if (!input) { prompt(); continue; }
      try {
        if (input === 'd') {
          show(await translator.differentAnswers(), null, null);
        } else if (input === 'w' || input.startsWith('w ')) {
          const own = input.slice(1).trim();
          if (own) {
            const out = await translator.writeYourOwn(own);
            tokensIn += out.tokens.input;
            tokensOut += out.tokens.output;
            console.log(`  ${green('say:')} ${out.text}  ${dim(secs(out.ms))}`);
          } else {
            console.log(amber('Type your reply after the w, for example: w Can we talk on Monday?'));
          }
        } else {
          show(await translator.line(input), input, null);
        }
      } catch (e) {
        console.log(amber(`Error: ${e instanceof Error ? e.message : String(e)}`));
      }
      prompt();
    }
  } finally {
    rl.close();
  }
}

async function sim(path: string): Promise<void> {
  const lines = readFileSync(resolve(process.cwd(), path), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines) show(await translator.line(line), line, null);
  show(await translator.differentAnswers(), null, null);
}

async function audio(path: string): Promise<void> {
  const dgKey = process.env.DEEPGRAM_API_KEY;
  if (!dgKey) fail('DEEPGRAM_API_KEY is not set. Audio mode needs it (see README).');
  const wav = readFileSync(resolve(process.cwd(), path));
  const at = wav.indexOf('data');
  if (wav.subarray(0, 4).toString() !== 'RIFF' || at < 0) fail(`${path} is not a WAV file.`);
  const pcm = wav.subarray(at + 8); // 16 kHz, 16-bit, mono expected
  const stt = new DeepgramClient(dgKey, 'multi');
  const pending: Promise<void>[] = [];
  let streamStart = 0;
  stt.onError((e) => console.error(amber(`speech to text: ${e.message}`)));
  stt.onTranscript((c) => {
    if (!c.isFinal || !c.text) return;
    const endedAt = streamStart + c.endMs; // the WAV is sent in real time, so audio time maps to wall time
    const sttMs = Date.now() - endedAt;
    pending.push(translator.line(c.text).then((r) => {
      const fromSpeech = { ...r, timing: { ...r.timing, translation: r.timing.translation + sttMs, done: r.timing.done + sttMs } };
      show(fromSpeech, c.text, sttMs);
    }));
  });
  await stt.start();
  streamStart = Date.now();
  const chunk = 3200; // 100 ms of 16 kHz 16-bit mono
  for (let off = 0; off < pcm.length; off += chunk) {
    stt.send(pcm.subarray(off, off + chunk));
    const due = streamStart + (off + chunk) / 32;
    await new Promise((r) => setTimeout(r, Math.max(0, due - Date.now())));
  }
  await new Promise((r) => setTimeout(r, 2500)); // let the last line finalize
  await stt.stop();
  await Promise.all(pending);
  console.log(dim('  (in audio mode, timings run from the end of speech)'));
}

// Print only an error's message: SDK error objects can carry request headers.
const message = (e: unknown): string => (e instanceof Error ? e.message : (e as { message?: string })?.message ?? 'unknown error');
process.on('unhandledRejection', (e) => fail(message(e)));
try {
  console.log(bold(`Bobi Between · you speak ${LANGUAGES[me as Lang]}, they speak ${LANGUAGES[them as Lang]}`));
  const simPath = arg('--sim');
  const audioPath = arg('--audio');
  if (audioPath) await audio(audioPath);
  else if (simPath) await sim(simPath);
  else await conversation();
  console.log(dim(`\nModel tokens: ${tokensIn} in, ${tokensOut} out (about $${((tokensIn * 0.1 + tokensOut * 0.5) / 1e6).toFixed(4)} at Haiku 5.5 list prices)`));
  process.exit(0);
} catch (e) {
  fail(message(e));
}
