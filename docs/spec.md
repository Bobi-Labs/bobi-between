# Bobi Between: spec

Draft, 2026-12-11.

## What it does

1. **Setup.** User 1 picks their own language and the language or languages the other person will speak. The
   consent notice comes first.
2. **They speak.** User 2 says a line, and Bobi Between shows it in User 1's language.
3. **Two replies.** Under the translation are two short replies. Each is shown in User 2's language, to read
   aloud, with User 1's language underneath.
4. **More options.** "Different answers" gives two new replies. "Write your own" takes a reply typed in User 1's
   language and shows it in User 2's language.

Replies never invent facts, numbers, dates or commitments. Where one is needed, the reply asks or offers to
confirm. From the spike: "I can confirm an exact estimate after reviewing the details."

## Why replies, not only translation

Live translation is now built into the big call apps. Google Meet made speech translation generally available
in February 2026 ([Workspace Updates](https://workspaceupdates.googleblog.com/2026/02/speech-translation-meet-ga.html)),
Zoom has a voice translator ([Zoom blog](https://www.zoom.com/en/blog/voice-translation-zoom/)), and DeepL Voice
works across Teams, Zoom and Meet ([DeepL](https://www.deepl.com/en/products/voice/deepl-voice-for-meetings)).

What Bobi Between adds:
- **It suggests what to say back.**
- **It works with any call app the computer plays**, so it doesn't depend on one platform's feature or plan.
- **It runs on your own keys and stores nothing.**

## Architecture

| Stage | What runs |
|---|---|
| Capture | A desktop window captures the system audio (the other person). The microphone is optional, used only as context for replies. |
| Speech to text | Deepgram Nova-3 streaming with `language=multi`: 55 languages, including Portuguese and English, with switching mid-call. |
| Translate and reply | Claude Haiku 5.5, thinking off, streamed: the translation line first, then the two replies. The last six lines go along as context. |
| Screen | One card per line: the translation, two reply rows, a Different answers button and a Write your own box. |

There's no server and no account. Everything runs on the user's machine, with their own Deepgram and Anthropic
keys stored encrypted.

## Latency

The target is under 3 seconds from the end of speech to the translation on screen.

- **Translation after a line arrives:** 0.54 to 0.85 s, measured with the spike on 2026-12-11 (Portuguese input,
  Haiku 5.5, streamed). Both replies were done by 1.1 to 1.5 s.
- **Deepgram's final transcript after speech ends:** about 1.7 s in our earlier live-call measurements with the
  same streaming setup.
- **Expected total:** about 2.3 to 2.6 s to the translation. The full audio path hasn't been measured end to end
  yet.

## Cost per call-hour

List prices on 2026-12-11.

| Item | Basis | Per hour |
|---|---|---|
| Deepgram Nova-3 streaming, multilingual | $0.0058 per minute per channel ([pricing](https://deepgram.com/pricing)) | $0.35 for their side only, $0.70 with your microphone too |
| Claude Haiku 5.5 | $0.10 / $0.50 per million input / output tokens; about 600 lines an hour at about 600 input and 150 output tokens each | about $0.08 |
| **Total** | | **about $0.43 to $0.78** |

## Consent and storage

- **A consent notice before every call,** in User 1's language, with a line User 1 can read out in User 2's
  language. Many places need every party's consent before a call is recorded or transcribed (in Portugal, Penal
  Code article 199).
- **Nothing stored by default:** no audio, no transcript, no log. Saving a transcript will be an opt-in setting,
  off unless switched on, and the notice will say when it's on.
- **Audio goes only to Deepgram, and text only to Anthropic,** under the user's keys.

## The spike

`spike/spike.ts` has two modes:
- **Audio:** it streams a WAV through Deepgram at real-time pace, with `--audio`.
- **Simulated:** it feeds in typed lines, with `--sim`.

Either way, it translates each line, offers two replies, runs Different answers and Write your own once each,
and prints timings and token cost. It writes nothing to disk.

## Open questions

- Deepgram's docs don't say whether a multichannel stream can take a different language on each channel.
  `language=multi` avoids the question; its accuracy against a fixed language still needs checking.
- Real Portuguese audio, recorded with the speaker's consent, to measure the full path.
