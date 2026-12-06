// Turns a chat recording and its tap marks into a proof scene: the phone at the left,
// the real recording inside it (1x on each tap and reply, 5x through the typing wait),
// one quiet line per tap at the right.
// node tools/build-proof.js <marks.json> <assets/video.mp4> <scene-id> <order|salon>
const fs = require('fs')
const path = require('path')

const [marksPath, videoSrc, sceneId, kind] = process.argv.slice(2)
const marks = JSON.parse(fs.readFileSync(marksPath, 'utf8'))
const taps = marks.filter((m) => /^(tap|send) /.test(m.label))
const placed = marks.find((m) => /order placed|booked/.test(m.label))
const endMark = marks.find((m) => m.label === 'end')
const loaded = marks.find((m) => m.label === 'loaded')

const LINES = kind === 'order'
  ? [
      [/ndiratidzei|menu/i, 'Tap the menu. Shona, Ndebele or English.'],
      [/mains|zvikafu|main/i, 'Pick a category.'],
      [/sadza|beef|nyama/i, 'Pick the dish. The price comes from the database.'],
      [/^tap \d/i, 'How many.'],
      [/pickup|delivery|kutora/i, 'Pickup or delivery.'],
      [/ecocash|cash/i, 'EcoCash or cash.'],
      [/^send /i, 'A name for the order.'],
      [/hongu|yes|confirm|simbisa/i, 'Confirm. Nothing is placed until you say so.'],
    ]
  : [
      [/^send /i, 'A name for the booking.'],
      [/^tap book an appointment/i, 'Tap to book.'],
      [/^tap (braids|hair|nails|treatments?|cuts?)$/i, 'Pick a category.'],
      [/gel nails|cornrows|braids|wash|cut|nails/i, 'Pick the service. The price comes from the database.'],
      [/nomsa|any stylist|stylist|tendai|rudo/i, 'Pick your stylist.'],
      [/mon|tue|wed|thu|fri|sat|sun|\d{1,2} (dec|jan)/i, 'Pick a day.'],
      [/^tap \d{1,2}:\d{2}/i, 'Only the times Nomsa is actually free.'],
      [/^send /i, 'A name for the booking.'],
      [/yes|book it|hongu|yebo|confirm/i, 'Confirm.'],
    ]
function lineFor(label, i) {
  for (const [re, text] of LINES) if (re.test(label)) return text
  return label.replace(/^(tap|send) /, '')
}

// Build media segments. Scene clock t; media clock m.
const segs = [] // { t, dur, m, rate }
const lines = [] // { t, dur, text }
let t = 0
const revealHold = kind === 'order' ? 3.2 : 1.2
// Welcome screen, held while the title lands.
// The chat opening (loader, then the welcome) plays under the reveal, so the first tap lands right after it.
const m0 = Math.max(0, taps[0].t - 0.6 - revealHold)
segs.push({ t, dur: revealHold, m: m0, rate: 1 })
t += revealHold
const punchAt = [] // scene times to punch the camera onto the chip row
const tapTimes = [] // scene times of each real tap, for a soft click
for (let i = 0; i < taps.length; i++) {
  const ti = taps[i].t
  const next = i + 1 < taps.length ? taps[i + 1].t : (placed ? placed.t : endMark.t)
  const aStart = Math.max(ti - 0.6, i === 0 ? m0 + revealHold : 0)
  const lineStart = t
  tapTimes.push(t + (ti - aStart))
  // A: the tap itself at 1x
  segs.push({ t, dur: ti + 0.7 - aStart, m: aStart, rate: 1 }); t += ti + 0.7 - aStart
  // B: the typing wait at 5x
  const bLen = next - 2.3 - (ti + 0.7)
  if (bLen > 0.4) { segs.push({ t, dur: bLen / 5, m: ti + 0.7, rate: 5 }); t += bLen / 5 }
  // C: the reply landing at 1x, up to just before the next tap
  const cStart = bLen > 0.4 ? next - 2.3 : ti + 0.7
  const cEnd = next - 0.6
  if (cEnd > cStart) { segs.push({ t, dur: cEnd - cStart, m: cStart, rate: 1 }); t += cEnd - cStart }
  lines.push({ t: lineStart, dur: t - lineStart, text: lineFor(taps[i].label, i) })
  const isDish = kind === 'order' ? i === 2 : i === 4
  const isLast = i === taps.length - 1
  if (isDish || isLast) punchAt.push({ at: lineStart + 0.1, release: lineStart + (ti + 0.7 - aStart) + 0.9 })
}
// The result card: from just before the last reply to a hold on the card.
const resultStart = (placed ? placed.t : endMark.t) - 0.6
const resultHold = 4.2
segs.push({ t, dur: resultHold, m: resultStart, rate: 1 }); t += resultHold
lines[lines.length - 1].dur = t - lines[lines.length - 1].t
const total = Math.round(t * 100) / 100

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const videos = segs.map((s, i) =>
  `      <video id="${sceneId}-v${i}" class="clip" src="${videoSrc}" muted playsinline data-start="${s.t.toFixed(2)}" data-duration="${s.dur.toFixed(2)}" data-media-start="${s.m.toFixed(2)}" data-playback-rate="${s.rate}" data-track-index="${2}"></video>`
).join('\n')
const clicks = tapTimes.map((tt, i) =>
  `    <audio id="${sceneId}-click${i}" class="clip" src="assets/sfx/click-soft.mp3" data-start="${(tt + 0.03).toFixed(2)}" data-duration="0.37" data-volume="0.5" data-track-index="3"></audio>`
).join('\n')
const lineEls = lines.map((l, i) =>
  `    <div id="${sceneId}-l${i}" class="clip ${sceneId}-line" data-start="${l.t.toFixed(2)}" data-duration="${l.dur.toFixed(2)}">${esc(l.text).split(' ').map((w) => `<span class="w">${w}</span>`).join(' ')}</div>`
).join('\n')
const lineTweens = lines.map((l, i) =>
  `    line("#${sceneId}-l${i}", ${l.t.toFixed(2)}, ${(l.t + l.dur).toFixed(2)});`
).join('\n')
const punchTweens = punchAt.map((p) =>
  `    tl.to("#${sceneId}-cam", { scale: 1.35, x: -149, y: -322, duration: 0.5, ease: "power2.inOut" }, ${p.at.toFixed(2)});\n    tl.to("#${sceneId}-cam", { scale: 1, x: 0, y: 0, duration: 0.5, ease: "power2.inOut" }, ${p.release.toFixed(2)});`
).join('\n')

const reveal = kind === 'order' ? `
    <div id="${sceneId}-reveal" class="clip" data-start="0.3" data-duration="2.9">
      <div id="${sceneId}-brand"><span class="w">Bvunza</span> <span class="w">Buza</span></div>
      <div id="${sceneId}-ask"><span class="w accent">Ask.</span></div>
    </div>` : `
    <div id="${sceneId}-reveal" class="clip" data-start="0.2" data-duration="1.4">
      <div id="${sceneId}-brand"><span class="w">The</span> <span class="w">salon</span> <span class="w">too.</span></div>
    </div>`
const revealTweens = kind === 'order' ? `
    words("#${sceneId}-brand", 0.3, 0.08); words("#${sceneId}-ask", 0.75, 0.08);
    tl.to("#${sceneId}-reveal .w", { opacity: 0, filter: "blur(8px)", duration: 0.16, ease: "power3.in", stagger: 0.012 }, 2.75);` : `
    words("#${sceneId}-brand", 0.2, 0.08);
    tl.to("#${sceneId}-reveal .w", { opacity: 0, filter: "blur(8px)", duration: 0.16, ease: "power3.in", stagger: 0.02 }, 1.35);`

const html = `<template>
  <style>
    #root { position: absolute; inset: 0; font-family: var(--font-display), sans-serif; color: var(--color-ink); }
    #${sceneId}-phone { position: absolute; left: 276px; top: 56px; width: 473px; height: 968px; }
    #${sceneId}-phone-body { position: absolute; inset: 0; border-radius: 56px; background: var(--color-ink); box-shadow: 0 40px 80px rgba(43, 33, 27, 0.28); }
    #${sceneId}-screen { position: absolute; left: 24px; top: 24px; width: 425px; height: 920px; border-radius: 36px; overflow: hidden; background: #FFFBF3; }
    #${sceneId}-cam { position: absolute; left: 0; top: 0; width: 425px; height: 920px; transform-origin: 0 0; }
    #${sceneId}-cam video { position: absolute; left: 0; top: 0; width: 425px; height: 920px; object-fit: cover; object-position: top left; }
    #${sceneId}-brand { position: absolute; left: 860px; top: 300px; font-size: 128px; font-weight: 800; letter-spacing: -0.03em; line-height: 1; }
    #${sceneId}-ask { position: absolute; left: 860px; top: 440px; font-size: 128px; font-weight: 800; letter-spacing: -0.03em; line-height: 1; }
    #${sceneId}-sub { position: absolute; left: 862px; top: 610px; width: 900px; font-size: 40px; font-weight: 600; line-height: 1.25; opacity: 0.85; }
    .accent { color: var(--color-accent); }
    .w { display: inline-block; }
    .${sceneId}-line { position: absolute; left: 860px; top: 470px; width: 920px; font-size: 56px; font-weight: 700; line-height: 1.12; letter-spacing: -0.015em; }
  </style>
  <div id="root" data-composition-id="${sceneId}" data-width="1920" data-height="1080">
    <div id="${sceneId}-phone">
      <div id="${sceneId}-phone-body"></div>
      <div id="${sceneId}-screen"><div id="${sceneId}-cam">
${videos}
      </div></div>
    </div>${reveal}
${lineEls}
${clicks}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    function words(sel, start, gap) {
      document.querySelectorAll(sel + " .w").forEach((w, i) => tl.fromTo(w, { opacity: 0, filter: "blur(6px)" }, { opacity: 1, filter: "blur(0px)", duration: 0.13, ease: "power2.out" }, start + i * gap));
    }
    function line(sel, start, end) {
      words(sel, start + 0.05, 0.04);
      tl.to(sel + " .w", { opacity: 0, filter: "blur(8px)", duration: 0.14, ease: "power3.in", stagger: 0.015 }, Math.max(start + 0.4, end - 0.22));
    }${revealTweens}
${lineTweens}
    tl.fromTo("#${sceneId}-cam", { scale: 1, x: 0, y: 0 }, { scale: 1, x: 0, y: 0, duration: 0.01 }, 0);
${punchTweens}
    window.__timelines["${sceneId}"] = tl;
  </script>
</template>
`
const out = path.join(__dirname, '..', 'compositions', sceneId + '.html')
fs.writeFileSync(out, html)
console.log(JSON.stringify({ scene: sceneId, total, segments: segs.length, lines: lines.map((l) => [l.t.toFixed(1), l.text]) }, null, 1))
