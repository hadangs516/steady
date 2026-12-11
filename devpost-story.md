## Inspiration

A benefits letter is not hard because the words are rare. It is hard because one sentence carries
four conditions, the paragraph has no landmarks, and the one line you must act on is buried in the
middle. People with dyslexia, ADHD, aphasia, low vision or a different first language do not need
the letter rewritten for them — they need to be able to meet it on their own terms.

That is the line we held: Steady changes *how* you read, never *what* the text says.

## What it does

Paste any text — a benefits notice, a medicine leaflet, exam instructions, a terms page — and Steady
lays it out as short lines:

- **Chunked lines.** Paragraphs become sentences, sentences become clauses, and clauses are merged
  into lines of 4–12 words, adjustable with a "Line length" slider. Nothing is deleted or reworded.
- **One place to look.** The current line is highlighted, everything else is muted. "Show only the
  current line" hides the rest entirely for readers who find a page of text overwhelming.
- **Your pace.** Press Space to play; Steady advances line by line at 60–240 words a minute. Arrow
  keys move by hand.
- **Read aloud.** With a speech voice available, the browser reads each line at the pace slider's
  rate; without one, Steady falls back to timed silent advance and says so instead of pretending.
- **Vision and colour.** Text size 16–34 px, three themes (paper, high contrast, dark), a reading
  ruler, and spacing controls. Every theme's contrast is measured in the test suite.
- **Resume.** Preferences, the text and the exact line you stopped on are saved on the device.

## How we built it

Plain HTML, CSS and JavaScript. `js/chunk.js` does the linguistic work in three passes and is pure
functions, so it can be tested on its own. `js/app.js` handles playback, speech, preferences and the
keyboard. There is no framework, no build step, and no network request after the page loads —
which is also the privacy story: the letter you paste never leaves your browser.

Accessibility was built in, not bolted on: a skip link, named controls, `aria-live` status messages,
focus-visible rings, 44 px targets, a radiogroup for themes with arrow-key support, and
`prefers-reduced-motion` support.

## Challenges

- **Chunking without rewriting.** Naive word wrapping produces nonsense rhythms ("If you do not /
  reply to this letter within / fourteen days"). Splitting on clause boundaries first, then merging
  up to a limit, kept the author's punctuation and produced lines that read like breaths.
- **Making contrast a fact.** Instead of guessing whether the muted lines were readable, the test
  computes the WCAG ratio of every theme and fails the build below 4.5:1 (body) or 7:1 (active line).
- **Speech that fails quietly.** Web Speech has no voice on some systems and can fire neither `end`
  nor `error`. Steady watches for that and falls back to timed advance so playback cannot stall.

## What we learned about AI

We used AI assistants while designing and reviewing this, but the accessibility claims are backed by
measurements, not by an assistant saying "looks accessible". The test suite computes the contrast
ratio of every theme and drives the page with the keyboard, and it fails the build rather than
trusting a screenshot. That habit — ask the machine to prove the claim — is the thing we are keeping.

## What's next

Word-level highlighting during speech, a Korean-first typography preset, exporting a reading state
for a carer to hand over, and testing with a dyslexia support group and a community advice service
before claiming any impact number.

## Built with

`javascript`, `html`, `css`, `web-speech-api`, `wcag`, `github-pages`
