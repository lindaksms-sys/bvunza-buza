// Builds index.html: a 9:16 forty-second cut of the Kwa Gogo order for TikTok and X.
// The phone sits in the safe zone, one short line above it per tap, then the kitchen board
// and a call to action. node tools/build-vertical.cjs
const fs = require('fs')
const path = require('path')

const marks = JSON.parse(fs.readFileSync(path.join(__dirname, 'gogo-marks.json'), 'utf8'))
const taps = marks.filter((m) => /^(tap|send) /.test(m.label))
const placed = marks.find((m) => m.label === 'order placed')

const LINES = ['Tap the menu.', 'Pick a category.', 'Pick the dish. Real prices.', 'How many.', 'Pickup or delivery.', 'Your name.', 'EcoCash or cash.', 'Confirm.']

// Scene clock t, media clock m.
const segs = []
const lines = []
const tapTimes = []
const punches = []
let t = 0
const HOOK = 2.8
// The welcome screen, nearly still, under the hook line.
segs.push({ t, dur: HOOK, m: 4.2, rate: 0.1 }); t += HOOK
let prevEnd = 4.2 + HOOK * 0.1
for (let i = 0; i < taps.length; i++) {
  const ti = taps[i].t
  const next = i + 1 < taps.length ? taps[i + 1].t : placed.t
  const lineStart = t
  const aStart = Math.max(ti - 0.4, prevEnd)
  const aEnd = ti + 0.6
  tapTimes.push(t + (ti - aStart))
  segs.push({ t, dur: aEnd - aStart, m: aStart, rate: 1 }); t += aEnd - aStart
  const aSceneEnd = t
  const cStart = Math.max(next - 2.3, aEnd)
  const cEnd = next - 0.4
  segs.push({ t, dur: cEnd - cStart, m: cStart, rate: 1 }); t += cEnd - cStart
  prevEnd = cEnd
  lines.push({ t: lineStart, dur: t - lineStart, text: LINES[i] })
  if (i === 2 || i === taps.length - 1) punches.push({ at: lineStart + 0.1, release: aSceneEnd + 0.5 })
}
// The order card.
const HOLD = 3.0
segs.push({ t, dur: HOLD, m: prevEnd, rate: 1 })
lines.push({ t, dur: HOLD, text: 'Order placed.' })
t += HOLD
const T_BOARD = Math.round(t * 100) / 100
const BOARD = 4.5
const T_CTA = Math.round((T_BOARD + BOARD) * 100) / 100
const CTA = 7
const TOTAL = Math.round((T_CTA + CTA) * 100) / 100

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const spanWords = (s) => esc(s).split(' ').map((w) => `<span class="w">${w}</span>`).join(' ')
const videos = segs.map((s, i) => `        <video id="v${i}" class="clip" src="assets/gogo.mp4" muted playsinline data-start="${s.t.toFixed(2)}" data-duration="${s.dur.toFixed(2)}" data-media-start="${s.m.toFixed(2)}" data-playback-rate="${s.rate}" data-track-index="2"></video>`).join('\n')
const lineEls = lines.map((l, i) => `      <div id="l${i}" class="clip line" data-start="${l.t.toFixed(2)}" data-duration="${l.dur.toFixed(2)}">${spanWords(l.text)}</div>`).join('\n')
const lineTweens = lines.map((l, i) => `      line("#l${i}", ${l.t.toFixed(2)}, ${(l.t + l.dur).toFixed(2)});`).join('\n')
const clicks = tapTimes.map((tt, i) => `      <audio id="click${i}" class="clip" src="assets/sfx/click-soft.mp3" data-start="${(tt + 0.03).toFixed(2)}" data-duration="0.37" data-volume="0.5" data-track-index="3"></audio>`).join('\n')
const punchTweens = punches.map((p) => `      tl.to("#cam", { scale: 1.3, x: -162, y: -351, duration: 0.45, ease: "power2.inOut" }, ${p.at.toFixed(2)});\n      tl.to("#cam", { scale: 1, x: 0, y: 0, duration: 0.45, ease: "power2.inOut" }, ${p.release.toFixed(2)});`).join('\n')

const html = `<!doctype html>
<html
  lang="en"
  data-composition-variables='[
    {"id":"color-ground","type":"color","label":"Background","default":"#F6EFE3"},
    {"id":"color-ink","type":"color","label":"Text","default":"#2B211B"},
    {"id":"color-accent","type":"color","label":"Accent","default":"#B5431F"},
    {"id":"color-done","type":"color","label":"Confirmed state","default":"#1F4A37"},
    {"id":"font-display","type":"string","label":"Display font","default":"Outfit"},
    {"id":"whatsapp-number","type":"string","label":"WhatsApp number","default":"+263 71 349 6289"}
  ]'
>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1080, height=1920" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { margin: 0; width: 1080px; height: 1920px; overflow: hidden; background: var(--color-ground); }
      #root { width: 100%; height: 100%; position: relative; font-family: var(--font-display), sans-serif; color: var(--color-ink); }
      #ground { position: absolute; inset: 0; background: var(--color-ground); }
      .w { display: inline-block; }
      .accent { color: var(--color-accent); }
      .done { color: var(--color-done); }
      /* Phone, inside the TikTok safe zone (top 250 to bottom 1650). */
      #phone { position: absolute; left: 246px; top: 480px; width: 588px; height: 1217px; }
      #phone-body { position: absolute; inset: 0; border-radius: 56px; background: var(--color-ink); box-shadow: 0 40px 80px rgba(43, 33, 27, 0.28); }
      #screen { position: absolute; left: 24px; top: 24px; width: 540px; height: 1169px; border-radius: 36px; overflow: hidden; background: #FFFBF3; }
      #cam { position: absolute; left: 0; top: 0; width: 540px; height: 1169px; transform-origin: 0 0; }
      #cam video { position: absolute; left: 0; top: 0; width: 540px; height: 1169px; object-fit: cover; object-position: top left; }
      #hook { position: absolute; left: 130px; top: 280px; width: 820px; font-size: 88px; font-weight: 800; line-height: 1.02; letter-spacing: -0.025em; }
      .line { position: absolute; left: 130px; top: 290px; width: 820px; font-size: 66px; font-weight: 700; line-height: 1.1; letter-spacing: -0.015em; }
      /* Kitchen board, the New column only. */
      #board { position: absolute; left: 40px; top: 470px; width: 1000px; height: 1180px; }
      #board-body { position: absolute; inset: 0; border-radius: 28px; background: var(--color-ink); box-shadow: 0 40px 80px rgba(43, 33, 27, 0.3); }
      #board-screen { position: absolute; left: 24px; top: 24px; width: 952px; height: 1132px; border-radius: 16px; overflow: hidden; background: #FFFBF3; }
      #board-img { position: absolute; left: -15px; top: 0; width: 2805px; height: 1203px; }
      /* Call to action. */
      #cta { position: absolute; inset: 0; background: var(--color-ground); }
      #cta-lockup { position: absolute; left: 0; top: 330px; width: 1080px; display: flex; align-items: center; justify-content: center; gap: 28px; }
      #cta-mark { width: 150px; height: 150px; border-radius: 34px; background: var(--color-accent); position: relative; overflow: hidden; }
      #cta-mark svg { position: absolute; inset: 0; width: 150px; height: 150px; }
      #cta-word { font-size: 96px; font-weight: 800; letter-spacing: -0.03em; }
      #cta-langs { position: absolute; left: 130px; top: 540px; width: 790px; text-align: center; font-size: 72px; font-weight: 800; line-height: 1.05; letter-spacing: -0.02em; }
      #cta-what { position: absolute; left: 130px; top: 740px; width: 790px; text-align: center; font-size: 42px; font-weight: 600; line-height: 1.25; opacity: 0.85; }
      #cta-pill { position: absolute; left: 160px; top: 890px; width: 760px; padding: 28px 0; border-radius: 999px; background: var(--color-done); color: #F7F0E3; text-align: center; font-size: 44px; font-weight: 800; }
      #cta-try { position: absolute; left: 130px; top: 1025px; width: 790px; text-align: center; font-size: 40px; font-weight: 600; opacity: 0.8; }
      #cta-dm { position: absolute; left: 130px; top: 1150px; width: 790px; text-align: center; font-size: 56px; font-weight: 800; line-height: 1.1; color: var(--color-accent); letter-spacing: -0.02em; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="${TOTAL}" data-width="1080" data-height="1920">
      <div id="ground"></div>

      <div id="phone">
        <div id="phone-body"></div>
        <div id="screen"><div id="cam">
${videos}
        </div></div>
      </div>

      <div id="hook" class="clip" data-start="0" data-duration="${HOOK}">${spanWords('Your WhatsApp')}<br />${spanWords('answers itself.')}</div>
${lineEls}

      <div id="board" class="clip" data-start="${T_BOARD}" data-duration="${BOARD}">
        <div id="board-body"></div>
        <div id="board-screen"><img id="board-img" src="assets/kitchen-board.png" alt="The kitchen board's New column with the order on it" /></div>
      </div>
      <div id="lb" class="clip line" data-start="${(T_BOARD + 0.4).toFixed(2)}" data-duration="${(BOARD - 0.4).toFixed(2)}">${spanWords('The kitchen sees it instantly.')}</div>

      <div id="cta" class="clip" data-start="${T_CTA}" data-duration="${CTA}">
        <div id="cta-lockup">
          <div id="cta-mark"><svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><path d="M18 20h22a10 10 0 0 1 0 20H26v8h-8z" fill="#F7F0E3"/><circle cx="48" cy="46" r="4" fill="#F7F0E3"/></svg></div>
          <div id="cta-word">Bvunza Buza</div>
        </div>
        <div id="cta-langs"><span class="w accent">Shona.</span> <span class="w done">Ndebele.</span> <span class="w">English.</span></div>
        <div id="cta-what">${spanWords('Orders and bookings on WhatsApp, 24 hours a day.')}</div>
        <div id="cta-pill">Try it: WhatsApp <span data-var-text="whatsapp-number">+263 71 349 6289</span></div>
        <div id="cta-try">Send the word GOGO</div>
        <div id="cta-dm">${spanWords('DM me to set it up for your business.')}</div>
      </div>

${clicks}
      <audio id="sfx-whoosh" class="clip" src="assets/sfx/whoosh.mp3" data-start="${T_BOARD}" data-duration="0.57" data-volume="0.35" data-track-index="3"></audio>
      <audio id="sfx-pop" class="clip" src="assets/sfx/pop.mp3" data-start="${(T_CTA + 0.15).toFixed(2)}" data-duration="0.72" data-volume="0.4" data-track-index="3"></audio>
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
      function words(sel, start, gap) {
        document.querySelectorAll(sel + " .w").forEach((w, i) => tl.fromTo(w, { opacity: 0, filter: "blur(6px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.13, ease: "power2.out" }, start + i * gap));
      }
      function line(sel, start, end) {
        words(sel, start + 0.05, 0.05);
        tl.to(sel + " .w", { opacity: 0, filter: "blur(8px)", duration: 0.14, ease: "power3.in", stagger: 0.015 }, Math.max(start + 0.4, end - 0.22));
      }
      // Hook.
      words("#hook", 0.15, 0.09);
      tl.to("#hook .w", { opacity: 0, filter: "blur(8px)", duration: 0.16, ease: "power3.in", stagger: 0.02 }, ${(HOOK - 0.3).toFixed(2)});
      // A breath of life on the phone while the hook reads.
      tl.fromTo("#phone", { y: 24, scale: 0.985 }, { y: 0, scale: 1, duration: 0.9, ease: "expo.out" }, 0);
${lineTweens}
      line("#lb", ${(T_BOARD + 0.4).toFixed(2)}, ${(T_BOARD + BOARD).toFixed(2)});
      tl.fromTo("#cam", { scale: 1, x: 0, y: 0 }, { scale: 1, x: 0, y: 0, duration: 0.01 }, 0);
${punchTweens}
      // The board rises over the phone, then drifts so the hold is never still.
      tl.fromTo("#board", { y: 1600 }, { y: 0, duration: 0.6, ease: "expo.out" }, ${T_BOARD});
      tl.fromTo("#board-img", { y: 0 }, { y: -70, duration: ${(BOARD - 0.6).toFixed(2)}, ease: "none" }, ${(T_BOARD + 0.6).toFixed(2)});
      // The call to action slides up over everything.
      tl.fromTo("#cta", { y: 1920 }, { y: 0, duration: 0.6, ease: "expo.out" }, ${T_CTA});
      tl.fromTo("#cta-mark", { scale: 0.6 }, { scale: 1, duration: 0.5, ease: "expo.out" }, ${(T_CTA + 0.4).toFixed(2)});
      tl.fromTo("#cta-word", { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.4, ease: "power3.out" }, ${(T_CTA + 0.55).toFixed(2)});
      words("#cta-langs", ${(T_CTA + 0.9).toFixed(2)}, 0.18);
      words("#cta-what", ${(T_CTA + 1.5).toFixed(2)}, 0.05);
      tl.fromTo("#cta-pill", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }, ${(T_CTA + 2.3).toFixed(2)});
      tl.fromTo("#cta-try", { opacity: 0 }, { opacity: 0.8, duration: 0.3, ease: "power2.out" }, ${(T_CTA + 2.6).toFixed(2)});
      words("#cta-dm", ${(T_CTA + 3.2).toFixed(2)}, 0.06);
      window.__timelines = window.__timelines || {};
      window.__timelines["main"] = tl;
      tl.seek(0);
    </script>
  </body>
</html>
`
fs.writeFileSync(path.join(__dirname, '..', 'index.html'), html)
console.log(JSON.stringify({ total: TOTAL, board: T_BOARD, cta: T_CTA, segments: segs.length, lines: lines.map((l) => [l.t.toFixed(1), l.dur.toFixed(1), l.text]) }))
