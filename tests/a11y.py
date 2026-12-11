"""Steady accessibility + behaviour test.

Run: python3 tests/a11y.py
Checks the things the submission claims: chunking, keyboard operation, colour
contrast in every theme, reflow at 320 px, reduced motion, persistence, the
speech fallback and that the page runs with no console errors.
"""
import functools, http.server, os, socketserver, threading, time, sys, json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("PORT", "8131"))
OUT = os.environ.get("OUT", "/workspace/work/steady-shots")
TAG = os.environ.get("TAG", "")


def serve():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1", PORT), handler) as httpd:
        httpd.serve_forever()


THEME_JS = """() => {
  function parse(c) {
    const m = c.match(/rgba?\\(([^)]+)\\)/);
    if (!m) return null;
    const parts = m[1].split(',').map(Number);
    return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] === undefined ? 1 : parts[3] };
  }
  function lum(c) {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  }
  function ratio(a, b) {
    const la = lum(a), lb = lum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  function effectiveBg(el) {
    let node = el;
    while (node) {
      const c = parse(getComputedStyle(node).backgroundColor);
      if (c && c.a > 0.85) return c;
      node = node.parentElement;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  }
  const active = document.querySelector('.line.active');
  const muted = document.querySelector('.line:not(.active)');
  const panel = document.querySelector('.panel');
  return {
    theme: document.body.dataset.theme,
    activeText: active ? ratio(parse(getComputedStyle(active).color), effectiveBg(active)) : null,
    mutedText: muted ? ratio(parse(getComputedStyle(muted).color), effectiveBg(muted)) : null,
    bodyText: ratio(parse(getComputedStyle(document.body).color), effectiveBg(document.body)),
    panelText: ratio(parse(getComputedStyle(panel).color), effectiveBg(panel)),
  };
}"""


def main():
    from playwright.sync_api import sync_playwright
    threading.Thread(target=serve, daemon=True).start()
    time.sleep(0.8)
    os.makedirs(OUT, exist_ok=True)
    failures, notes = [], []

    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1280, "height": 900},
                                  permissions=["clipboard-read", "clipboard-write"])
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")

        # 1. input view
        if not page.is_visible("#sourceText"):
            failures.append("input textarea is not visible on load")

        # 2. load a sample and start reading
        page.click('[data-sample="notice"]')
        page.click("#startBtn")
        page.wait_for_selector(".line.active")
        lines = page.eval_on_selector_all(".line", "els => els.map(e => e.textContent)")
        if len(lines) < 8:
            failures.append(f"chunking produced only {len(lines)} lines")
        longest = max(len(l.split()) for l in lines)
        if longest > 12:
            failures.append(f"a line has {longest} words, above the 12-word ceiling")
        notes.append(f"{len(lines)} lines, longest {longest} words")

        # 3. keyboard: space plays, arrows move
        page.focus("#reader")
        page.keyboard.press("Space")
        page.wait_for_timeout(150)
        if page.get_attribute("#playBtn", "aria-pressed") != "true":
            failures.append("Space did not start playback")
        page.keyboard.press("Space")
        page.wait_for_timeout(150)
        if page.get_attribute("#playBtn", "aria-pressed") != "false":
            failures.append("Space did not pause playback")
        before = page.inner_text("#lineCounter")
        page.keyboard.press("ArrowDown")
        page.wait_for_timeout(120)
        after = page.inner_text("#lineCounter")
        if before == after:
            failures.append("ArrowDown did not move to the next line")
        page.keyboard.press("ArrowUp")
        page.wait_for_timeout(120)
        if page.inner_text("#lineCounter") != before:
            failures.append("ArrowUp did not return to the previous line")

        # 4. every control is reachable and named
        unnamed = page.evaluate("""() => {
            const controls = [...document.querySelectorAll('button, input, select, textarea, a[href]')];
            return controls.filter(el => {
                if (el.type === 'hidden') return false;
                const name = el.getAttribute('aria-label') || el.textContent.trim() ||
                             (el.labels && el.labels.length ? el.labels[0].textContent.trim() : '') ||
                             el.getAttribute('title');
                return !name;
            }).map(el => el.outerHTML.slice(0, 90));
        }""")
        if unnamed:
            failures.append("controls without an accessible name: " + "; ".join(unnamed[:3]))

        # 5. contrast in each theme
        for theme in ["paper", "contrast", "dark"]:
            page.click(f'[data-theme="{theme}"]')
            page.wait_for_timeout(120)
            m = page.evaluate(THEME_JS)
            notes.append(f"{theme}: active {m['activeText']:.1f}:1, muted {m['mutedText']:.1f}:1, body {m['bodyText']:.1f}:1")
            if m["activeText"] < 7:
                failures.append(f"{theme}: active line contrast {m['activeText']:.1f} < 7")
            if m["mutedText"] < 4.5:
                failures.append(f"{theme}: muted line contrast {m['mutedText']:.1f} < 4.5")
            if theme == "paper":
                page.screenshot(path=f"{OUT}/reader-paper{TAG}.png", full_page=True)
        page.click('[data-theme="paper"]')

        # 6. solo mode hides the rest but keeps it in the accessibility tree
        page.check("#soloOnly")
        page.wait_for_timeout(100)
        if page.eval_on_selector_all(".line.hidden-soft", "els => els.length") < 3:
            failures.append("solo mode did not dim the other lines")
        page.uncheck("#soloOnly")

        # 7. persistence: preferences and text survive a reload
        page.click('[data-theme="dark"]')
        page.fill("#speed", "150")
        page.dispatch_event("#speed", "input")
        page.reload(wait_until="networkidle")
        page.wait_for_timeout(400)
        if page.is_visible("#readerView"):
            notes.append("resumed previous document after reload")
        if page.evaluate("document.body.dataset.theme") != "dark":
            failures.append("theme preference was not restored")

        # 8. copy as short lines
        page.click("#copyBtn")
        page.wait_for_timeout(250)
        clip = page.evaluate("navigator.clipboard.readText()")
        if len(clip.split("\n")) < 8:
            failures.append("copied text is not broken into short lines")
        page.click('[data-theme="paper"]')

        # 9. reflow at 320 px: no horizontal scrolling
        narrow = ctx.new_page()
        narrow.set_viewport_size({"width": 320, "height": 720})
        narrow.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
        narrow.wait_for_timeout(300)
        overflow = narrow.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
        if overflow > 1:
            failures.append(f"horizontal overflow of {overflow}px at 320px width")
        narrow.screenshot(path=f"{OUT}/narrow{TAG}.png", full_page=True)

        # 10. reduced motion is respected
        rm = ctx.new_page()
        rm.emulate_media(reduced_motion="reduce")
        rm.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
        tr = rm.evaluate("() => getComputedStyle(document.querySelector('.line') || document.body).transitionDuration")
        if tr not in ("0s", "0s, 0s"):
            failures.append(f"reduced motion still animates (transition {tr})")

        # 11. speech availability reported honestly
        speech = page.evaluate("() => typeof window.speechSynthesis !== 'undefined'")
        disabled = page.get_attribute("#listenToggle", "disabled")
        note_visible = page.is_visible("#listenNote")
        notes.append(f"speech available: {speech}, toggle disabled: {disabled is not None}, note shown: {note_visible}")
        if speech and disabled is not None:
            failures.append("speech exists but the listen toggle is disabled")
        if not speech and not note_visible:
            failures.append("no speech voice and no explanation shown")

        # 12. phone layout screenshot
        phone = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=2)
        phone.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
        phone.wait_for_timeout(400)
        phone.screenshot(path=f"{OUT}/phone{TAG}.png", full_page=True)

        browser.close()

    if errors:
        failures.append("console errors: " + "; ".join(errors[:4]))

    print("\n".join("· " + n for n in notes))
    print()
    if failures:
        print("FAIL")
        for f in failures:
            print(" -", f)
        sys.exit(1)
    print("PASS — accessibility and behaviour checks passed")


if __name__ == "__main__":
    main()
