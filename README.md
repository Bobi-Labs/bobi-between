<p align="center">
  <img src="docs/images/header.png" width="1280" alt="Bobi Between: a live call translator that suggests replies">
</p>

<p align="center">What they said in your language, and two replies you can say back in theirs.</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-38844a" alt="License: MIT"></a>
  <a href="#status"><img src="https://img.shields.io/badge/status-early,_command_line-2b1610" alt="Status: early, command line"></a>
  <a href="#languages"><img src="https://img.shields.io/badge/languages-EN_PT_ES_DE_FR-2b1610" alt="Languages: English, Portuguese, Spanish, German, French"></a>
  <a href="docs/test-runs/2026-12-11.md"><img src="https://img.shields.io/badge/language_test-20%2F20_pairs-38844a" alt="Language test: 20 of 20 pairs passed"></a>
</p>

<p align="center">
  <img src="docs/images/run.png" width="1280" alt="Terminal output of a real run. The user speaks English and the other person Portuguese. For each of three Portuguese lines, the English translation appears, then two suggested replies in Portuguese with their English meaning underneath, then the timings: translations in 0.63 to 0.86 seconds, replies done in 1.05 to 1.44 seconds. A final block offers two different answers to the last line.">
</p>

Bobi Between is a live call translator. When the other person speaks, you see what they said in your
language. Under it are two short replies you can say back, each written in their language with yours
underneath, so you know what you're saying.

The model is told never to make up facts, numbers, times or promises. Where one is needed, the reply offers
to check, or leaves a blank for you to fill in, such as `[your company]`. It can still slip, so read a reply
before you say it. When the two languages of a reply don't match (one names a date, the other leaves a blank),
the reply is left out and you're told.

## Status

Early, and built in the open. What runs today is a command-line app:

- **Conversation mode:** type or paste what they said and get the translation and two replies. `d` gives
  different answers, `w` translates a reply you write yourself.
- **Sample mode:** plays a file of lines, for trying it without a call.
- **Audio mode:** streams a WAV file through Deepgram speech to text, then translates each line.

The desktop app, which would listen to whatever your computer plays during a call, isn't built yet. See
[What's next](#whats-next).

## Languages

English, Portuguese (Portugal), Spanish, German and French, in every direction: 20 pairs. All 20 were run with
real model calls on 2026-12-11 and passed the test's checks: a translation and two replies came back, in the
right form. The test doesn't judge translation quality. The outputs are in
[docs/test-runs/2026-12-11.md](docs/test-runs/2026-12-11.md) for anyone to read, and the model does make
mistakes: in [one audio run](docs/test-runs/2026-12-11-audio.md), "what would you need from us" came out in
French as "from you".

## Try it

Needs Node 24 and pnpm, and an [Anthropic API key](https://console.anthropic.com/). Audio mode also needs a
[Deepgram API key](https://console.deepgram.com/).

```
git clone https://github.com/Bobi-Labs/bobi-between.git
cd bobi-between
pnpm install
```

Put your keys in a `.env` file at the repo root. It's gitignored.

```
ANTHROPIC_API_KEY=...
DEEPGRAM_API_KEY=...
```

Then pick your language with `--me` and theirs with `--them` (`en`, `pt`, `es`, `de` or `fr`):

```
pnpm start --me en --them pt
```

Or play a sample file in their language (there's one for each language in `samples/`):

```
pnpm start --me en --them de --sim samples/de.txt
```

Audio mode, on Windows: make an English test clip with the built-in Windows voice, then stream it.

```
powershell -File scripts/make-clip.ps1
pnpm start --me pt --them en --audio scripts/clip-en.wav
```

Run the language test yourself (20 model calls, about $0.003):

```
pnpm test:languages
```

## Measured so far

| What | Result | Record |
|---|---|---|
| Translation on screen after a typed line arrives | 0.56 to 0.84 s, across all 20 pairs | [language test](docs/test-runs/2026-12-11.md) |
| Both replies done | 1.06 to 1.54 s | [language test](docs/test-runs/2026-12-11.md) |
| End of speech to translation on screen, one 19-second clip of synthetic English | 0.78 to 1.18 s | [audio test](docs/test-runs/2026-12-11-audio.md) |

Not measured yet: real call audio, with noise, accents and people talking over each other. Cost per call-hour
is estimated at about $0.43 to $0.78 at list prices; the working is in the
[spec](docs/spec.md#cost-per-call-hour).

## Privacy and keys

- **Nothing is stored:** no audio, no transcript, no log file.
- Text goes to Anthropic, and in audio mode the audio goes to Deepgram, both under your own API keys. Nothing
  goes anywhere else.
- Your keys stay in your local `.env` file, which git ignores.
- **Ask first.** In many places, transcribing a call needs everyone's consent; in Portugal, for example, Penal
  Code article 199 applies. The planned desktop app will show a consent notice before every call.

## What's next

- The desktop app: capture of the computer's audio, the consent notice first, one card per line with
  Different answers and Write your own buttons.
- Audio tests in all five languages, then a consented test on a real call.

The plan and the reasoning are in the [spec](docs/spec.md).

## Licence

MIT. Built by [Bobi Labs](https://bobilabs.dev).
