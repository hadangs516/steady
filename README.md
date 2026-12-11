# Steady

**Dense text, one line at a time.** Steady takes a benefits letter, a medicine leaflet, a terms page
or an exam instruction and lays it out as short lines you read at your own pace — silently or read
aloud. It never rewrites the words.

Play: https://hadangs516.github.io/steady/ · Built for **Hack4Service: AccessHack 2026**.

## The problem it addresses

Public and medical information is written for confident readers: long sentences, dense clauses,
no clear place to look. For people with dyslexia, ADHD, aphasia, low vision, a traumatic brain
injury, or a different first language, reading that text is where access to a service stops —
before they can apply, consent, or follow a dosage.

Steady does not simplify or paraphrase. Deciding what someone's legal or medical text "really
means" is not a helper's call; instead it changes the reading experience:

| Need | What Steady does |
| --- | --- |
| Working-memory load | Splits paragraphs into sentences, sentences into clauses, and merges them into lines of 4–12 words (the "Line length" slider) |
| Losing your place | One highlighted line, the rest muted; optional "show only the current line" |
| Attention and pacing | Play/pause with Space; pace from 60 to 240 words a minute; arrow keys step line by line |
| Reading with your ears | "Read aloud" uses the browser's speech voice, rate follows the pace slider, with a timed fallback when no voice exists |
| Low vision | Text size 16–34 px, three colour themes, optional reading ruler, 200 % zoom reflow |
| Screen reader users | Every control has a name, positions are announced in an `aria-live` status, keyboard-complete |
| Privacy | Everything runs in the page — no account, no upload, no analytics; text and place are saved only in this browser's storage |

## How the chunking works

`js/chunk.js`, in three passes:

1. **Paragraphs → sentences** on `. ! ? …` (and Korean `。？！`), keeping the punctuation.
2. **Sentences → clauses** on `, ; : — –` and at coordinating words (*and, but, because, which,
   if…*) once a clause has at least three words, so the line break lands where a reader would
   pause.
3. **Clauses → lines** merged greedily up to the word limit, and hard-split only when a single
   clause is longer than the limit. Nothing is deleted, reordered or reworded.

## Accessibility claims, checked

`tests/a11y.py` drives the real page in Chromium and checks:

- Chunk output: no line above the 12-word ceiling; 30+ lines from the dense sample.
- Keyboard: Space starts and pauses, ArrowDown/ArrowUp move exactly one line.
- Every button, input and link has an accessible name.
- Contrast in all three themes (measured, not assumed): paper 17.6:1 active / 7.7:1 muted,
  high contrast 14.3:1 / 11.6:1, dark 14.4:1 / 8.8:1.
- Solo mode dims the other lines but keeps them in the accessibility tree.
- Preferences and the reading position survive a reload.
- "Copy as short lines" really puts line-broken text on the clipboard.
- No horizontal scrolling at 320 px width.
- `prefers-reduced-motion` removes transitions.
- Speech availability is reported honestly: toggle disabled with an explanation when the browser
  has no voice.

Run it:

    LD_LIBRARY_PATH=/workspace/tools/chromedeps/usr/lib/x86_64-linux-gnu \
      python3 tests/a11y.py

## Run it

    python3 -m http.server 8081     # http://localhost:8081

Static files only. No build step, no dependencies, no network requests after load.

## What is next

- Word-level highlighting while reading aloud.
- Sharing a "reading state" as a plain-text file so a carer can hand over the same place.
- A Korean-first typography preset (line length and spacing tuned for Hangul).
- User testing with a dyslexia support group and a community advice service.

## Credits

Design, code and copy: 한지유 (Jiyu Han), 2026. AI assistants were used for ideation, a second
review pass and copy editing; the accessibility behaviour is verified by the test suite above
rather than asserted.
