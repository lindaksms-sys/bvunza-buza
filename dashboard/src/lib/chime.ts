let ctx: AudioContext | null = null

/** Browsers only allow sound after a user gesture, so call this on the first click or key press. */
export function primeChime() {
  try {
    if (!ctx) ctx = new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    ctx = null
  }
}

/** A short two-note kitchen bell. Silent until primeChime has run. */
export function chime() {
  if (!ctx || ctx.state !== 'running') return
  const t = ctx.currentTime
  const notes: Array<[number, number]> = [
    [880, 0],
    [1318.5, 0.16],
  ]
  for (const [freq, delay] of notes) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, t + delay)
    gain.gain.exponentialRampToValueAtTime(0.35, t + delay + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.6)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t + delay)
    osc.stop(t + delay + 0.7)
  }
}
