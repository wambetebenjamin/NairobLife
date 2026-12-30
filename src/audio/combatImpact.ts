/** Short synthesized thud for a landed on-foot strike; called only after a hit. */
export function playCombatImpact(): void {
  if (typeof window === 'undefined') return
  const AudioCtx = window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) return
  const context = new AudioCtx()
  const now = context.currentTime
  const osc = context.createOscillator(), gain = context.createGain(), filter = context.createBiquadFilter()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(118, now)
  osc.frequency.exponentialRampToValueAtTime(48, now + 0.13)
  filter.type = 'lowpass'; filter.frequency.setValueAtTime(240, now)
  gain.gain.setValueAtTime(0.16, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17)
  osc.connect(filter); filter.connect(gain); gain.connect(context.destination)
  osc.start(now); osc.stop(now + 0.18)
  window.setTimeout(() => { if (context.state !== 'closed') void context.close() }, 250)
}
