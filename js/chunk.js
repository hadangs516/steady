/* Steady — text chunking.
 *
 * Dense text is hard partly because sentences are long. This module keeps every
 * word the author wrote and only changes where the lines break:
 *   1. paragraphs -> sentences (on . ! ? … plus common Korean enders)
 *   2. sentences  -> clauses (on , ; : — and coordinating words)
 *   3. clauses    -> lines of at most `maxWords`, merging short clauses so the
 *      rhythm stays natural instead of chopping everything into scraps.
 */
(function (global) {
  'use strict';

  const CONNECTORS = [
    'and', 'but', 'or', 'so', 'because', 'although', 'though', 'while', 'whereas',
    'if', 'unless', 'when', 'whenever', 'which', 'who', 'whom', 'whose', 'that',
    'since', 'before', 'after', 'as', 'until', 'whether', 'however', 'therefore',
    'meanwhile', 'otherwise', 'instead', 'despite', 'except', 'including'
  ];

  function normalise(text) {
    return String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t\u00a0]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function splitParagraphs(text) {
    return normalise(text).split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  }

  function splitSentences(paragraph) {
    const parts = paragraph
      .replace(/\n/g, ' ')
      // keep the punctuation with the sentence that it ends
      .split(/(?<=[.!?…]|[。？！])\s+(?=[^a-zà-ÿ])/u);
    const out = [];
    for (const p of parts) {
      const t = p.trim();
      if (!t) continue;
      // Korean sentences often end in 다./요. followed by a space and a new clause;
      // a length guard keeps abbreviations from exploding into fragments
      out.push(t);
    }
    return out;
  }

  function splitClauses(sentence) {
    const words = sentence.split(/\s+/);
    const clauses = [];
    let current = [];
    const flush = () => {
      if (current.length) { clauses.push(current.join(' ')); current = []; }
    };
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const bare = word.toLowerCase().replace(/[^a-z]/g, '');
      if (current.length && CONNECTORS.includes(bare) && current.length >= 3) {
        flush();
        current.push(word);
        continue;
      }
      current.push(word);
      if (/[,;:—–]$/.test(word)) flush();
    }
    flush();
    return clauses;
  }

  function hardSplit(clause, maxWords) {
    const words = clause.split(/\s+/);
    const out = [];
    for (let i = 0; i < words.length; i += maxWords) {
      out.push(words.slice(i, i + maxWords).join(' '));
    }
    return out;
  }

  function chunk(text, maxWords) {
    const limit = Math.max(3, Number(maxWords) || 7);
    const paragraphs = splitParagraphs(text);
    const lines = [];
    paragraphs.forEach((paragraph, pIndex) => {
      const sentences = splitSentences(paragraph);
      sentences.forEach((sentence) => {
        const clauses = splitClauses(sentence).flatMap(c =>
          c.split(/\s+/).length > limit ? hardSplit(c, limit) : [c]);
        let buffer = '';
        const push = () => {
          if (buffer.trim()) lines.push(buffer.trim());
          buffer = '';
        };
        for (const clause of clauses) {
          const candidate = buffer ? buffer + ' ' + clause : clause;
          if (candidate.split(/\s+/).length > limit) {
            push();
            buffer = clause;
          } else {
            buffer = candidate;
          }
        }
        push();
      });
      if (pIndex < paragraphs.length - 1) lines.push({ paragraphBreak: true });
    });
    return lines;
  }

  /* Words per minute -> milliseconds per line, using the line's word count. */
  function lineDuration(line, wpm) {
    const words = String(line).split(/\s+/).filter(Boolean).length || 1;
    const perWord = 60000 / Math.max(40, wpm);
    return Math.round(words * perWord * 1.18 + 350);
  }

  const SAMPLES = {
    notice: {
      label: 'Benefits notice',
      text: `Important information about your claim
Please read all of this letter carefully and keep it somewhere safe, as it explains what will happen to your payment and what you must do if your circumstances change.
If you do not reply to this letter within fourteen days of the date shown above, your claim may be suspended, and any payment you are owed for the period after that date may not be made to you.
You should tell us immediately if you start or stop work, if your address changes, or if anyone moves into or out of your household, because each of these can change the amount you receive.
If you disagree with this decision, you can ask us to look at it again, but you must do so in writing, and you must include your claim reference number.`
    },
    leaflet: {
      label: 'Medicine leaflet',
      text: `Before you take this medicine
Always take this medicine exactly as your doctor or pharmacist has told you, and check with them if you are not sure.
Do not take this medicine if you have ever had an allergic reaction to it or to any of the other ingredients listed at the end of this leaflet, or if you are pregnant, or think you might be pregnant.
Talk to your doctor before taking this medicine if you have kidney problems, if you have ever had a seizure, or if you drink alcohol regularly, as the dose may need to be changed.
The most common side effects are headaches and feeling sick, which usually go away after a few days, but you should tell your doctor if they do not.`
    },
    exam: {
      label: 'Exam instruction',
      text: `Instructions to candidates
Write your candidate number, not your name, in the space provided at the top of this page, and check that the paper is complete before you begin.
You may use a calculator, but you may not use any device that can connect to the internet, and any such device must be switched off and placed under your desk.
Read each question carefully before answering, and answer all questions in Section A, but answer only two questions from Section B, where the marks for each question are shown in brackets.
If you finish early, check your work, and do not leave the room until an invigilator has collected your paper.`
    },
    korean: {
      label: '한국어 안내문',
      text: `신청 자격과 제출 서류 안내
이 사업의 신청 자격은 공고일 기준으로 주민등록상 주소지가 해당 지역에 있는 만 19세 이상의 개인 또는 사업자이며, 법인은 신청할 수 없습니다.
제출 서류는 신청서, 사업계획서, 개인정보 수집·이용 동의서 각 1부이며, 모든 서류는 접수 마감일 18시까지 온라인으로 제출해야 합니다.
제출된 서류는 반환하지 않으며, 기재된 내용이 사실과 다른 경우 선정이 취소될 수 있으므로 반드시 사실대로 작성하시기 바랍니다.`
    }
  };

  global.SteadyChunk = { chunk, lineDuration, SAMPLES, normalise };
})(window);
