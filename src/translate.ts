// The translate-and-reply loop. One streamed Claude call per line from the
// other person: the translation comes first (so it can be shown at once),
// then two replies, each in their language with yours underneath.

import Anthropic from '@anthropic-ai/sdk';

export const LANGUAGES = {
  en: 'English',
  pt: 'Portuguese (Portugal)',
  es: 'Spanish',
  de: 'German',
  fr: 'French',
} as const;
export type Lang = keyof typeof LANGUAGES;

// A fill-in blank is a note to the user, so it is always in the user's language.
const BLANK: Record<Lang, string> = {
  en: '[your company]',
  pt: '[a sua empresa]',
  es: '[su empresa]',
  de: '[Ihr Unternehmen]',
  fr: '[votre entreprise]',
};

export function isLang(code: string): code is Lang {
  return Object.hasOwn(LANGUAGES, code);
}

// Fast and cheap; thinking off keeps the first words on screen in well under a second.
export const MODEL = 'claude-haiku-5-5';

export interface Reply { them: string; me: string }
export interface Result {
  translation: string;
  replies: Reply[];
  /** Replies left out because their two halves disagreed (see parse). */
  dropped: number;
  raw: string;
  // Milliseconds from the start of the call to: first token, translation complete, all done.
  timing: { firstToken: number; translation: number; done: number };
  tokens: { input: number; output: number };
}

export class Translator {
  private readonly client: Anthropic;
  private readonly me: Lang;
  private readonly them: Lang;
  private readonly history: string[] = [];
  private lastLine = '';
  private offered: Reply[] = [];

  constructor(apiKey: string, me: Lang, them: Lang) {
    this.client = new Anthropic({ apiKey });
    this.me = me;
    this.them = them;
  }

  private system(): string {
    const me = LANGUAGES[this.me];
    const them = LANGUAGES[this.them];
    return (
      `You are a live call interpreter. User 1 speaks ${me}; the other person speaks ${them}.\n` +
      `For the newest line from the other person, output exactly three lines and nothing else:\n` +
      `T: <the line translated into ${me}: faithful and natural, nothing added or left out>\n` +
      `1: <a short reply User 1 could say, in ${them}> || <the same reply in ${me}>\n` +
      `2: <a different short reply, in ${them}> || <the same reply in ${me}>\n` +
      `Replies are things User 1 can say aloud: short and polite.\n` +
      `You know nothing about User 1: not their name, company, work, experience, prices, dates or plans. ` +
      `Never state any of these. Where a reply needs one, put a short blank in square brackets for User 1 ` +
      `to fill in, such as ${BLANK[this.me]}. A blank is a note to User 1, so it is ALWAYS written in ${me}, ` +
      `and it is copied unchanged into both halves of the reply, even the ${them} half. ` +
      `Never fill a blank in yourself. ` +
      `Never invent numbers, times or commitments (no "today", "by Friday", "we will"); where one is ` +
      `needed, the reply offers to confirm.`
    );
  }

  private context(): string {
    return this.history.length ? `Conversation so far:\n${this.history.slice(-6).join('\n')}\n\n` : '';
  }

  /** Translate a line from the other person and offer two replies. */
  async line(text: string, onTranslation?: (t: string) => void): Promise<Result> {
    const result = await this.ask(`${this.context()}Newest line from the other person:\n${text}`, onTranslation);
    this.history.push(`Them: ${text}`);
    this.lastLine = text;
    this.offered = result.replies;
    return result;
  }

  /** Two new replies to the last line, unlike the ones already offered. */
  async differentAnswers(): Promise<Result> {
    if (!this.lastLine) throw new Error('No line to answer yet.');
    const offered = this.offered.map((r) => `- ${r.them}`).join('\n');
    const result = await this.ask(
      `${this.context()}User 1 wants two DIFFERENT replies to the newest line, unlike these already offered:\n` +
        `${offered}\n\nNewest line from the other person:\n${this.lastLine}`,
    );
    this.offered = [...this.offered, ...result.replies];
    return result;
  }

  /** Translate a reply User 1 typed in their own language into the other person's. */
  async writeYourOwn(text: string): Promise<{ text: string; ms: number; tokens: { input: number; output: number } }> {
    const t0 = Date.now();
    const res = await this.client.messages.create({
      model: MODEL,
      max_tokens: 300,
      thinking: { type: 'disabled' },
      system:
        `Translate User 1's message from ${LANGUAGES[this.me]} into ${LANGUAGES[this.them]}, ` +
        `for them to say aloud on a call. Output only the translation.`,
      messages: [{ role: 'user', content: text }],
    });
    const out = res.content
      .filter((b): b is Anthropic.TextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('')
      .trim();
    this.history.push(`User 1: ${out}`);
    return { text: out, ms: Date.now() - t0, tokens: { input: res.usage.input_tokens, output: res.usage.output_tokens } };
  }

  private async ask(user: string, onTranslation?: (t: string) => void): Promise<Result> {
    const t0 = Date.now();
    let raw = '';
    let firstToken = -1;
    let translation = -1;
    const stream = this.client.messages.stream({
      model: MODEL,
      max_tokens: 500,
      thinking: { type: 'disabled' },
      system: this.system(),
      messages: [{ role: 'user', content: user }],
    });
    stream.on('text', (delta) => {
      if (firstToken < 0) firstToken = Date.now() - t0;
      raw += delta;
      if (translation < 0 && /\n\s*1:/.test(raw)) {
        translation = Date.now() - t0;
        onTranslation?.(parse(raw).translation);
      }
    });
    const msg = await stream.finalMessage();
    const done = Date.now() - t0;
    const parsed = parse(raw);
    if (translation < 0) {
      translation = done;
      onTranslation?.(parsed.translation);
    }
    return {
      ...parsed,
      raw: raw.trim(),
      timing: { firstToken, translation, done },
      tokens: { input: msg.usage.input_tokens, output: msg.usage.output_tokens },
    };
  }
}

const BLANK_RE = /\[[^\]]+\]/g;

/**
 * Blanks like [your company] are notes to the user, so they stay in the user's
 * language in both halves. The model sometimes translates one anyway, so the
 * user's-language blanks are copied into the other half, in order, when both
 * halves have the same number of them.
 */
function blankCount(s: string): number {
  return (s.match(BLANK_RE) ?? []).length;
}

export function sameBlanks(reply: Reply): Reply {
  const mine = reply.me.match(BLANK_RE) ?? [];
  const theirs = reply.them.match(BLANK_RE) ?? [];
  if (mine.length === 0 || mine.length !== theirs.length) return reply;
  let i = 0;
  return { ...reply, them: reply.them.replace(BLANK_RE, () => mine[i++] ?? '') };
}

/** Read the T / 1 / 2 lines. Anything that doesn't match is left out of the parsed form (raw keeps it). */
export function parse(raw: string): { translation: string; replies: Reply[]; dropped: number } {
  let translation = '';
  const replies: Reply[] = [];
  let dropped = 0;
  for (const line of raw.split('\n')) {
    const t = line.match(/^\s*T:\s*(.+)$/);
    if (t?.[1]) translation = t[1].trim();
    const r = line.match(/^\s*[12]:\s*(.+?)\s*\|\|\s*(.+)$/);
    if (r?.[1] && r[2]) {
      const reply = sameBlanks({ them: r[1].trim(), me: r[2].trim() });
      // Different numbers of blanks mean the halves say different things (one fills in a
      // date the other leaves blank, say). The user would read one and say the other,
      // so the reply is dropped rather than shown.
      if (blankCount(reply.them) === blankCount(reply.me)) replies.push(reply);
      else dropped++;
    }
  }
  return { translation, replies, dropped };
}
