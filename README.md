# Bobi Between

A live call translator that also helps you answer. When the other person speaks, you see what they said in
your language. Under it are two short replies you can say back, each written in their language with yours
underneath, so you know what you're saying.

[![License: MIT](https://img.shields.io/badge/license-MIT-38844a)](./LICENSE)
[![Status: early spike](https://img.shields.io/badge/status-early_spike-2b1610)](#status)
[![Runs locally](https://img.shields.io/badge/runs-locally-2b1610)](#privacy-and-consent)
[![Bring your own keys](https://img.shields.io/badge/API_keys-bring_your_own-2b1610)](#try-the-spike)

## Status

This is the start of the project, built in the open. Today there's a [spec](docs/spec.md) and a command-line
spike that runs the translate-and-reply loop. There's no app to install yet.

## How it will work

1. Before the call, pick your language and the language the other person will speak. A consent notice comes
   first (see below).
2. They say something. A few seconds after they finish (the target is under three), you see it in your language.
3. Two replies appear under it, each in their language with yours underneath. Read one out, or press
   **Different answers** for two more.
4. Or type your own reply in your language and get it back in theirs, ready to say.

Replies never make up facts, numbers, dates or promises. Where one is needed, the reply offers to check.

It listens to whatever your computer plays, so it works with any call app: a browser call, WhatsApp Desktop,
or a phone call routed through your PC.

## Privacy and consent

- **Nothing is stored by default:** no audio, no transcript, no log file.
- Audio goes to Deepgram for speech to text, and text goes to Anthropic for translation, both under your own
  API keys. Nothing goes anywhere else.
- **Ask first.** In many places, recording or transcribing a call needs everyone's consent; in Portugal, for
  example, Penal Code article 199 applies. The app will show a consent notice before every call, with a line
  you can read out in the other person's language.

## Cost

Roughly $0.43 to $0.78 per call-hour at list prices, paid to Deepgram and Anthropic on your own keys. The
working is in the [spec](docs/spec.md#cost-per-call-hour).

## Try the spike

Needs Node 24 and pnpm. Put your keys in a `.env` file at the repo root:

```
ANTHROPIC_API_KEY=...
DEEPGRAM_API_KEY=...
```

Then:

```
pnpm install
pnpm spike --sim lines-pt.txt --them pt --me en
```

`--sim` feeds in typed lines, so only the Anthropic key is used. To run a real audio clip through Deepgram on
Windows, make the English test clip with the built-in Windows voice and stream it:

```
powershell -File spike/make-clip.ps1
pnpm spike --audio clip-en.wav --them en --me pt
```

## Licence

MIT. Built by [Bobi Labs](https://bobilabs.dev).
