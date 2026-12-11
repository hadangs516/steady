/* Steady — reader logic. */
(function () {
  'use strict';

  const S = window.SteadyChunk;
  const $ = (sel) => document.querySelector(sel);

  const PREFS_KEY = 'steady.prefs.v1';
  const DOC_KEY = 'steady.doc.v1';

  const DEFAULTS = {
    speed: 110, size: 20, width: 30, spacing: 1.7,
    theme: 'paper', soloOnly: false, ruler: false, listen: false
  };

  const state = {
    prefs: Object.assign({}, DEFAULTS),
    lines: [],
    index: 0,
    playing: false,
    timer: null,
    speaking: false,
    text: ''
  };

  const hasSpeech = typeof window.speechSynthesis !== 'undefined' &&
                    typeof window.SpeechSynthesisUtterance !== 'undefined';

  /* ---------------- preferences ---------------- */

  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
      state.prefs = Object.assign({}, DEFAULTS, saved);
    } catch (e) { state.prefs = Object.assign({}, DEFAULTS); }
  }

  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs)); } catch (e) { /* private mode */ }
  }

  function applyPrefs() {
    const p = state.prefs;
    document.body.dataset.theme = p.theme;
    const reader = $('#reader');
    reader.style.setProperty('--text-size', p.size + 'px');
    reader.style.setProperty('--line-height', String(p.spacing));
    reader.style.setProperty('--measure', p.width + 'ch');

    $('#speed').value = String(p.speed);
    $('#speedOut').textContent = `${p.speed} words a minute`;
    $('#size').value = String(p.size);
    $('#sizeOut').textContent = `${p.size} px`;
    $('#width').value = String(p.width);
    $('#widthOut').textContent = `${p.width} characters`;
    $('#spacing').value = String(p.spacing);
    $('#spacingOut').textContent = p.spacing.toFixed(1);

    document.querySelectorAll('[data-theme]').forEach((btn) => {
      btn.setAttribute('aria-checked', btn.dataset.theme === p.theme ? 'true' : 'false');
    });
    $('#soloOnly').checked = p.soloOnly;
    $('#rulerToggle').checked = p.ruler;
    $('#listenToggle').checked = p.listen && hasSpeech;
    $('#ruler').hidden = !p.ruler;
    renderLines();
    positionRuler();
  }

  /* ---------------- chunking ---------------- */

  function maxWords() {
    return Math.min(12, Math.max(4, Math.round(state.prefs.width / 5.5)));
  }

  function rebuild(keepPosition) {
    const fraction = state.lines.length ? state.index / Math.max(1, state.lines.length - 1) : 0;
    state.lines = S.chunk(state.text, maxWords());
    if (keepPosition) {
      state.index = Math.round(fraction * Math.max(0, visibleCount() - 1));
    } else {
      state.index = 0;
    }
    renderLines();
    setActive(state.index, { announce: false, scroll: true });
  }

  function visibleCount() {
    return state.lines.filter(l => typeof l === 'string').length;
  }

  /* ---------------- rendering ---------------- */

  function renderLines() {
    const host = $('#lines');
    host.innerHTML = '';
    let visible = 0;
    state.lines.forEach((line, i) => {
      if (typeof line !== 'string') {
        const gap = document.createElement('div');
        gap.className = 'para-gap';
        gap.setAttribute('aria-hidden', 'true');
        host.append(gap);
        return;
      }
      visible++;
      const p = document.createElement('p');
      p.className = 'line';
      p.dataset.index = String(i);
      p.dataset.order = String(visible);
      p.textContent = line;
      host.append(p);
    });
    applyLineClasses();
  }

  function applyLineClasses() {
    const solo = state.prefs.soloOnly;
    document.querySelectorAll('.line').forEach((el) => {
      const active = Number(el.dataset.index) === state.index;
      el.classList.toggle('active', active);
      el.classList.toggle('muted', !active);
      el.classList.toggle('hidden-soft', solo && !active);
      if (active) el.setAttribute('aria-current', 'true');
      else el.removeAttribute('aria-current');
    });
  }

  function currentLine() {
    return typeof state.lines[state.index] === 'string' ? state.lines[state.index] : '';
  }

  function setActive(index, opts) {
    const options = Object.assign({ announce: false, scroll: false, speak: false }, opts || {});
    const strings = [];
    state.lines.forEach((l, i) => { if (typeof l === 'string') strings.push(i); });
    if (!strings.length) return;
    const clamped = Math.max(strings[0], Math.min(strings[strings.length - 1], index));
    // skip paragraph gap markers
    let target = clamped;
    if (typeof state.lines[target] !== 'string') {
      const next = strings.find(i => i >= target);
      target = next === undefined ? strings[strings.length - 1] : next;
    }
    state.index = target;
    applyLineClasses();

    const active = document.querySelector(`.line[data-index="${target}"]`);
    if (active) {
      if (options.scroll) active.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (document.activeElement === document.body) active.setAttribute('tabindex', '-1');
    }

    const order = active ? active.dataset.order : '1';
    $('#lineCounter').textContent = `Line ${order} of ${visibleCount()}`;
    const pct = Math.round((Number(order) - 1) / Math.max(1, visibleCount() - 1) * 100);
    $('#progress').textContent = `${pct}%`;
    positionRuler();

    if (options.announce) {
      announce(`${currentLine()}`);
    }
    if (options.speak) speak(currentLine());
    savePosition();
  }

  function positionRuler() {
    if (!state.prefs.ruler) return;
    const ruler = $('#ruler');
    const active = document.querySelector('.line.active');
    if (!active) { ruler.hidden = true; return; }
    ruler.hidden = false;
    const host = $('#reader');
    const hb = host.getBoundingClientRect();
    const ab = active.getBoundingClientRect();
    ruler.style.top = `${ab.top - hb.top + host.scrollTop - 6}px`;
    ruler.style.height = `${ab.height + 12}px`;
  }

  function announce(text) {
    const live = $('#liveStatus');
    live.textContent = '';
    window.setTimeout(() => { live.textContent = text; }, 40);
  }

  /* ---------------- playback ---------------- */

  function play() {
    if (!state.lines.length || state.playing) return;
    state.playing = true;
    $('#playBtn').setAttribute('aria-pressed', 'true');
    $('#playLabel').textContent = 'Pause';
    announce('Playing.');
    step({ speak: state.prefs.listen && hasSpeech });
  }

  function pause() {
    state.playing = false;
    window.clearTimeout(state.timer);
    state.timer = null;
    if (hasSpeech) window.speechSynthesis.cancel();
    state.speaking = false;
    $('#playBtn').setAttribute('aria-pressed', 'false');
    $('#playLabel').textContent = 'Play';
    announce('Paused.');
  }

  function toggle() {
    if (state.playing) pause(); else play();
  }

  function step(opts) {
    window.clearTimeout(state.timer);
    if (!state.playing) return;
    const line = currentLine();
    if (!line) { pause(); return; }
    const words = line.split(/\s+/).length;
    if (state.prefs.listen && hasSpeech && opts && opts.speak) {
      speak(line);
      return;
    }
    const wait = S.lineDuration(line, state.prefs.speed);
    state.timer = window.setTimeout(() => {
      if (!state.playing) return;
      if (!advance(1)) { pause(); }
    }, wait);
  }

  function speak(text) {
    if (!hasSpeech) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = Math.min(2, Math.max(0.5, state.prefs.speed / 150));
    utter.pitch = 1;
    utter.lang = document.documentElement.lang || 'en';
    utter.onend = () => {
      state.speaking = false;
      if (state.playing && advance(1)) {
        const next = currentLine();
        if (next) speak(next);
      } else if (state.playing) {
        pause();
      }
    };
    utter.onerror = () => {
      state.speaking = false;
      // fall back to timed playback rather than stopping silently
      if (state.playing) step({ speak: false });
    };
    state.speaking = true;
    window.speechSynthesis.speak(utter);
  }

  function advance(delta) {
    const strings = [];
    state.lines.forEach((l, i) => { if (typeof l === 'string') strings.push(i); });
    const pos = strings.indexOf(state.index);
    const nextPos = pos + delta;
    if (nextPos < 0) { setActive(strings[0], { announce: false }); return false; }
    if (nextPos >= strings.length) { setActive(strings[strings.length - 1], { announce: false }); return false; }
    setActive(strings[nextPos], { announce: false, scroll: true });
    return true;
  }

  /* ---------------- views ---------------- */

  function showReader(resume) {
    $('#inputView').hidden = true;
    $('#readerView').hidden = false;
    renderLines();
    setActive(state.index, { announce: false, scroll: true });
    $('#readerTitle').textContent = resume ? 'Reading, where you stopped' : 'Reading';
    announce(resume ? `Resumed at line ${state.index + 1}.` : 'Ready. Press Space to play.');
    const reader = $('#reader');
    reader.focus();
    requestAnimationFrame(positionRuler);
  }

  function startFromText(text, opts) {
    const clean = S.normalise(text);
    if (clean.split(/\s+/).length < 4) {
      $('#inputStatus').textContent = 'Add at least a sentence so there is something to read.';
      return;
    }
    state.text = clean;
    state.index = (opts && opts.index) || 0;
    rebuild(false);
    state.index = Math.max(0, (opts && opts.index) || 0);
    setActive(state.index, { announce: false, scroll: true });
    saveDoc();
    showReader(Boolean(opts && opts.resume));
  }

  function saveDoc() {
    try {
      localStorage.setItem(DOC_KEY, JSON.stringify({
        text: state.text, index: state.index, savedAt: Date.now()
      }));
    } catch (e) { /* ignore */ }
  }

  function savePosition() {
    if (state.text) saveDoc();
  }

  function restoreDoc() {
    try {
      const doc = JSON.parse(localStorage.getItem(DOC_KEY) || 'null');
      if (!doc || !doc.text) return false;
      state.text = doc.text;
      rebuild(false);
      state.index = Math.min(doc.index || 0, Math.max(0, state.lines.length - 1));
      setActive(state.index, { announce: false });
      showReader(true);
      return true;
    } catch (e) { return false; }
  }

  /* ---------------- wiring ---------------- */

  function bindControls() {
    $('#startBtn').addEventListener('click', () => startFromText($('#sourceText').value));
    $('#clearBtn').addEventListener('click', () => {
      $('#sourceText').value = '';
      $('#inputStatus').textContent = '';
      $('#sourceText').focus();
    });

    document.querySelectorAll('[data-sample]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sample = S.SAMPLES[btn.dataset.sample];
        if (!sample) return;
        $('#sourceText').value = sample.text;
        $('#inputStatus').textContent = `Loaded the ${sample.label.toLowerCase()} sample.`;
        $('#startBtn').focus();
      });
    });

    $('#playBtn').addEventListener('click', toggle);
    $('#newTextBtn').addEventListener('click', () => {
      pause();
      $('#readerView').hidden = true;
      $('#inputView').hidden = false;
      $('#sourceText').focus();
    });

    $('#speed').addEventListener('input', (e) => {
      state.prefs.speed = Number(e.target.value);
      $('#speedOut').textContent = `${state.prefs.speed} words a minute`;
      savePrefs();
      if (state.playing && !state.prefs.listen) step({ speak: false });
    });

    $('#size').addEventListener('input', (e) => {
      state.prefs.size = Number(e.target.value);
      $('#sizeOut').textContent = `${state.prefs.size} px`;
      $('#reader').style.setProperty('--text-size', state.prefs.size + 'px');
      savePrefs(); positionRuler();
    });

    let widthTimer = null;
    $('#width').addEventListener('input', (e) => {
      state.prefs.width = Number(e.target.value);
      $('#widthOut').textContent = `${state.prefs.width} characters`;
      $('#reader').style.setProperty('--measure', state.prefs.width + 'ch');
      savePrefs();
      window.clearTimeout(widthTimer);
      widthTimer = window.setTimeout(() => {
        const wasPlaying = state.playing;
        if (wasPlaying) pause();
        rebuild(true);
        if (wasPlaying) play();
      }, 320);
    });

    $('#spacing').addEventListener('input', (e) => {
      state.prefs.spacing = Number(e.target.value);
      $('#spacingOut').textContent = state.prefs.spacing.toFixed(1);
      $('#reader').style.setProperty('--line-height', String(state.prefs.spacing));
      savePrefs(); positionRuler();
    });

    document.querySelectorAll('[data-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.prefs.theme = btn.dataset.theme;
        document.body.dataset.theme = state.prefs.theme;
        document.querySelectorAll('[data-theme]').forEach((b) => {
          b.setAttribute('aria-checked', b.dataset.theme === state.prefs.theme ? 'true' : 'false');
        });
        savePrefs();
      });
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const buttons = [...document.querySelectorAll('[data-theme]')];
          const i = buttons.indexOf(btn);
          const next = buttons[(i + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
          next.focus(); next.click();
        }
      });
    });

    $('#soloOnly').addEventListener('change', (e) => {
      state.prefs.soloOnly = e.target.checked;
      applyLineClasses(); savePrefs();
      announce(e.target.checked ? 'Only the current line is shown.' : 'All lines are shown.');
    });

    $('#rulerToggle').addEventListener('change', (e) => {
      state.prefs.ruler = e.target.checked;
      $('#ruler').hidden = !state.prefs.ruler;
      savePrefs(); positionRuler();
    });

    $('#listenToggle').addEventListener('change', (e) => {
      if (!hasSpeech) { e.target.checked = false; return; }
      state.prefs.listen = e.target.checked;
      savePrefs();
      if (state.playing) {
        if (state.prefs.listen) speak(currentLine());
        else { window.speechSynthesis.cancel(); step({ speak: false }); }
      }
      announce(e.target.checked ? 'Reading aloud is on.' : 'Reading aloud is off.');
    });

    $('#copyBtn').addEventListener('click', async () => {
      const text = state.lines.map(l => typeof l === 'string' ? l : '').join('\n').replace(/\n{3,}/g, '\n\n');
      try {
        await navigator.clipboard.writeText(text);
        announce('Copied as short lines.');
      } catch (err) {
        announce('Copy failed. Select the text on the page instead.');
      }
    });

    $('#eraseBtn').addEventListener('click', () => {
      pause();
      try {
        localStorage.removeItem(DOC_KEY);
        localStorage.removeItem(PREFS_KEY);
      } catch (e) { /* private mode */ }
      state.text = '';
      state.lines = [];
      $('#sourceText').value = '';
      $('#readerView').hidden = true;
      $('#inputView').hidden = false;
      $('#lines').innerHTML = '';
      announce('Saved copy erased. Nothing remains on this device.');
      $('#sourceText').focus();
    });

    $('#resetBtn').addEventListener('click', () => {
      state.prefs = Object.assign({}, DEFAULTS);
      savePrefs(); applyPrefs();
      announce('Settings reset.');
    });

    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', positionRuler);
    $('#reader').addEventListener('scroll', positionRuler, { passive: true });
  }

  function onKey(e) {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'textarea' || tag === 'input' || tag === 'select') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.code === 'Space') { e.preventDefault(); toggle(); return; }
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (state.playing) pause();
      advance(1);
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (state.playing) pause();
      advance(-1);
      return;
    }
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      state.prefs.size = Math.min(34, state.prefs.size + 2);
      applyPrefs(); savePrefs(); return;
    }
    if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      state.prefs.size = Math.max(16, state.prefs.size - 2);
      applyPrefs(); savePrefs(); return;
    }
  }

  function init() {
    loadPrefs();
    if (!hasSpeech) {
      state.prefs.listen = false;
      $('#listenToggle').disabled = true;
      $('#listenNote').hidden = false;
    }
    bindControls();
    applyPrefs();
    if (!restoreDoc()) {
      $('#sourceText').focus();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
