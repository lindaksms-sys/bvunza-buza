// Records a chat flow on the live widget for the demo film. Needs playwright-core (npm i playwright-core),
// a local Chrome and ffmpeg on PATH. Run from a scratch folder, then copy <flow>.mp4 to assets/ and
// <flow>-marks.json to tools/, and rebuild the scene with build-proof.cjs.
//
// Records a web chat flow with Chrome's screencast (JPEG frames, no live encoder), then
// assembles an MP4 with ffmpeg. node record2.js <outDir> gogo|tino
const { chromium } = require('playwright-core')
const { execFileSync } = require('child_process')
const path = require('path')
const fs = require('fs')

const SITE = 'https://bvunza.creativehauz.space'
const OUT = process.argv[2]
const FLOW = process.argv[3] || 'gogo'
const FRAMES = path.join(OUT, FLOW + '-frames')
fs.mkdirSync(FRAMES, { recursive: true })
for (const f of fs.readdirSync(FRAMES)) fs.unlinkSync(path.join(FRAMES, f))

const PHONE = { width: 390, height: 844 }
const REF_KEY = 'bvunza.customer_ref'
const log = []
let t0 = 0
const now = () => (Date.now() - t0) / 1000
const mark = (label) => { log.push({ t: now(), label }); console.log(now().toFixed(1) + 's', label) }

async function waitForReply(page) {
  await page.waitForSelector('[aria-label="The assistant is typing"]', { timeout: 5000 }).catch(() => {})
  await page.waitForSelector('[aria-label="The assistant is typing"]', { state: 'detached', timeout: 90000 })
  await page.waitForTimeout(1500)
}
async function tapQuickStart(page, label) {
  const chip = page.getByRole('group', { name: 'Quick starts' }).getByRole('button', { name: label, exact: true })
  await chip.waitFor({ timeout: 30000 })
  await chip.hover(); await page.waitForTimeout(400)
  await chip.click(); mark('tap ' + label)
  await waitForReply(page)
}
async function say(page, text) {
  const box = page.getByLabel('Your message')
  await box.click()
  await box.pressSequentially(text, { delay: 55 })
  await page.waitForTimeout(500)
  await page.keyboard.press('Enter'); mark('send ' + text)
  await waitForReply(page)
}
async function lastChips(page) {
  const groups = page.getByRole('group', { name: 'Tap an answer' })
  const n = await groups.count()
  if (n === 0) return []
  const buttons = groups.nth(n - 1).getByRole('button')
  const labels = await buttons.allTextContents()
  return labels.map((label, i) => ({ label: label.trim(), button: buttons.nth(i) }))
}
async function tapChip(page, c) {
  await c.button.hover(); await page.waitForTimeout(400)
  await c.button.click(); mark('tap ' + c.label)
  await waitForReply(page)
}
async function bodyText(page) { return page.locator('main, body').first().innerText() }

;(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const ctx = await browser.newContext({ viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [REF_KEY, `film-${FLOW}-${Date.now().toString(36)}`])
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  const frames = [] // { t, file }
  let n = 0
  cdp.on('Page.screencastFrame', async (ev) => {
    const file = path.join(FRAMES, String(n++).padStart(5, '0') + '.jpg')
    fs.writeFileSync(file, Buffer.from(ev.data, 'base64'))
    frames.push({ t: now(), file })
    await cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {})
  })
  t0 = Date.now()
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 })
  log.push({ t: 0, label: 'start' })

  if (FLOW === 'gogo') {
    await page.goto(`${SITE}/chat/kwa-gogo`, { waitUntil: 'load' }); mark('loaded')
    await page.waitForTimeout(1500)
    await tapQuickStart(page, 'Ndiratidzei menu')
    let chips = await lastChips(page)
    await tapChip(page, chips.find((c) => /^(mains|main)/i.test(c.label)) || chips[0])
    chips = await lastChips(page)
    await tapChip(page, chips.find((c) => /sadza.*(beef|nyama|mombe)/i.test(c.label)) || chips[0])
    for (let turn = 0; turn < 10; turn++) {
      const body = await bodyText(page)
      const tail = body.slice(-700)
      if (/(order|oda|i-oda)[^\n]{0,40}#?\s?1\d\d\b|#1\d\d\b|order (placed|number)/i.test(tail)) { mark('order placed'); break }
      chips = await lastChips(page)
      if (chips.length) {
        const pick = (re) => chips.find((c) => re.test(c.label))
        const c = pick(/^2\b/) || pick(/^(pickup|kutora|ndichauya)/i) || pick(/ecocash/i) || pick(/^(yes|hongu|yebo|confirm|simbisa|qinisekisa)/i) || chips[0]
        await tapChip(page, c)
      } else {
        const low = tail.toLowerCase()
        let answer = 'Hongu'
        if (/zita|ibizo|name/.test(low)) answer = 'Tendai Moyo'
        else if (/mangani|zingaki|how many|quantity/.test(low)) answer = '2'
        else if (/kero|ikheli|address/.test(low)) answer = 'Pickup'
        await say(page, answer)
      }
    }
    await page.waitForTimeout(4000); mark('end')
  } else {
    await page.goto(`${SITE}/chat/mai-tino-salon`, { waitUntil: 'load' }); mark('loaded')
    await page.waitForTimeout(1500)
    await tapQuickStart(page, 'Book an appointment')
    for (let turn = 0; turn < 12; turn++) {
      const body = await bodyText(page)
      const tail = body.slice(-700)
      if (/booked|confirmed|yabhukwa|ibhukiwe|appointment[^\n]{0,60}(booked|confirmed)|see you/i.test(tail) && turn > 3) { mark('booked'); break }
      const chips = await lastChips(page)
      if (chips.length) {
        const pick = (re) => chips.find((c) => re.test(c.label))
        const c = pick(/gel nails/i) || pick(/^nomsa/i) || pick(/^(yes|book it|hongu|yebo|confirm)/i) || chips[0]
        await tapChip(page, c)
      } else {
        const low = tail.toLowerCase()
        let answer = 'Yes'
        if (/zita|ibizo|name/.test(low)) answer = 'Rudo Dube'
        else if (/nguva|isikhathi|what time|time/.test(low)) answer = '10:00'
        else if (/zuva|usuku|which day|day|date/.test(low)) answer = 'Tuesday'
        await say(page, answer)
      }
    }
    await page.waitForTimeout(4000); mark('end')
  }

  await cdp.send('Page.stopScreencast').catch(() => {})
  await page.waitForTimeout(300)
  await ctx.close(); await browser.close()

  // Assemble: concat demuxer with real frame durations, 30 fps output.
  const list = path.join(OUT, FLOW + '-frames.txt')
  const lines = []
  for (let i = 0; i < frames.length; i++) {
    const dur = i + 1 < frames.length ? frames[i + 1].t - frames[i].t : 1.0
    lines.push(`file '${frames[i].file.replace(/\\/g, '/')}'`, `duration ${Math.max(dur, 0.01).toFixed(3)}`)
  }
  lines.push(`file '${frames[frames.length - 1].file.replace(/\\/g, '/')}'`)
  fs.writeFileSync(list, lines.join('\n') + '\n')
  const mp4 = path.join(OUT, FLOW + '.mp4')
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-vf', 'scale=780:1688:flags=lanczos,format=yuv420p', '-r', '30', '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-movflags', '+faststart', mp4], { stdio: 'inherit' })
  // Offset marks so that media time 0 is the first frame.
  const first = frames[0].t
  fs.writeFileSync(path.join(OUT, FLOW + '-marks.json'), JSON.stringify(log.map((l) => ({ t: Math.max(0, l.t - first), label: l.label })), null, 2))
  console.log('frames', frames.length, 'saved', mp4)
})().catch((e) => { console.error(e); process.exit(1) })
