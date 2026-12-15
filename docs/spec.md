# Bobi Between: spec

Draft, updated 2026-12-11.

## What it does

1. **Setup.** User 1 picks their own language and the language the other person will speak. In the planned
   desktop app, the consent notice comes first.
2. **They speak.** User 2 says a line, and Bobi Between shows it in User 1's language.
3. **Two replies.** Under the translation are two short replies. Each is shown in User 2's language, to read
   aloud, with User 1's language underneath.
4. **More options.** "Different answers" gives two new replies. "Write your own" takes a reply typed in User 1's
   language and shows it in User 2's language.

The model is told never to invent facts, numbers, times or commitments. Where one is needed, the reply offers to
confirm, or leaves a blank in square brackets for User 1 to fill in, such as `[your company]`. A blank is a note
to User 1, so it's always in User 1's language, in both halves of the reply. The model is told to do this, and
the code copies User 1's blanks into the other half in case it doesn't.

The model can still slip. On 2026-12-15 a German reply ([record](test-runs/2026-12-15-mismatch.md)) promised a list "bis zum Ende der Woche" (by the end of
the week) while its English half left `[by when]` blank. So when the two halves of a reply have different numbers
of blanks, the code leaves that reply out and says so, rather than show User 1 one thing to read and another to
say. A slip that both halves share still gets through, which is why User 1 reads before speaking.

## Languages

English, Portuguese (Portugal), Spanish, German and French, in every direction: 20 pairs. Each pair was run with
real model calls on 2026-12-11 and passed the test's checks: a translation and two replies, in the right form,
with any blanks the same in both halves. The test doesn't judge translation quality; the outputs are in
[test-runs/2026-12-11.md](test-runs/2026-12-11.md) to read. One known error, from the [second audio run](test-runs/2026-12-11-audio.md): "what would you
need from us" came out in French as "from you", reversing who gives what.

Deepgram's multilingual mode covers more languages than these five. Adding one here means a sample file, an entry
in the language list, and a passing test run.

## Why replies, not only translation

Live translation is now built into the big call apps. Google Meet made speech translation generally available
in February 2026 ([Workspace Updates](https://workspaceupdates.googleblog.com/2026/02/speech-translation-meet-ga.html)),
Zoom has a voice translator ([Zoom blog](https://www.zoom.com/en/blog/voice-translation-zoom/)), and DeepL Voice
works across Teams, Zoom and Meet ([DeepL](https://www.deepl.com/en/products/voice/deepl-voice-for-meetings)).

What Bobi Between adds:
- **It suggests what to say back.**
- **It works with any call app the computer plays** (planned desktop app), so it doesn't depend on one
  platform's feature or plan.
- **It runs on your own keys and stores nothing.**

## Architecture

| Stage | Now: command line | Planned: desktop app |
|---|---|---|
| Input | Typed or pasted lines, a sample file, or a WAV file | The computer's system audio (the other person); the microphone optional, as context for replies |
| Speech to text | Deepgram Nova-3 streaming with `language=multi`, for WAV input | The same |
| Translate and reply | Claude Haiku 5.5, thinking off, streamed: the translation line first, then the two replies. The last six lines go along as context. | The same |
| Screen | Terminal output | One card per line: the translation, two reply rows, a Different answers button and a Write your own box |

There's no server and no account. Everything runs on the user's machine with their own Deepgram and Anthropic
keys. The command-line app reads them from a `.env` file; the desktop app will store them encrypted.

Code: `src/translate.ts` (the translate-and-reply loop and the language list), `src/stt.ts` (the Deepgram
client), `src/cli.ts` (the command-line app).

## Latency

The target is under 3 seconds from the end of speech to the translation on screen.

- **Translation after a typed line arrives:** 0.56 to 0.84 s across all 20 language pairs. Both replies were
  done by 1.06 to 1.54 s. ([test run](test-runs/2026-12-11.md))
- **The full audio path,** one run of a 19-second clip of clean, synthetic English speech into Portuguese: the
  speech-to-text line arrived 0.19 to 0.26 s after the words ended, the translation was on screen 0.78 to
  1.18 s after, and both replies by 1.01 to 1.75 s. ([audio test](test-runs/2026-12-11-audio.md))
- **Not measured yet:** real call audio, with noise, accents and people talking over each other.

## Cost per call-hour

List prices on 2026-12-11. An estimate, not a measured hour.

| Item | Basis | Per hour |
|---|---|---|
| Deepgram Nova-3 streaming, multilingual | $0.0058 per minute per channel ([pricing](https://deepgram.com/pricing)) | $0.35 for their side only, $0.70 with your microphone too |
| Claude Haiku 5.5 | $0.10 / $0.50 per million input / output tokens; about 600 lines an hour at about 600 input and 150 output tokens each | about $0.08 |
| **Total** | | **about $0.43 to $0.78** |

The 20-pair language test cost $0.0025 in model calls.

## Consent and storage

- **A consent notice before every call** (planned desktop app), in User 1's language, with a line User 1 can
  read out in User 2's language. Many places need every party's consent before a call is recorded or
  transcribed (in Portugal, Penal Code article 199).
- **Nothing stored by default:** no audio, no transcript, no log. Saving a transcript will be an opt-in setting,
  off unless switched on, and the notice will say when it's on.
- **Audio goes only to Deepgram, and text only to Anthropic,** under the user's keys.

## Open questions

- Deepgram's docs don't say whether a multichannel stream can take a different language on each channel.
  `language=multi` avoids the question; its accuracy against a fixed language still needs checking.
- Real audio in each of the five languages, recorded with the speakers' consent, to measure the full path.
