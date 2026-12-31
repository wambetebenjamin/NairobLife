import { useEffect } from 'react'

export type CarVoiceMode = 'OFF' | 'SUBARU_BOXER' | 'POLICE_V8'

/** Lightweight synthesized idle/rev loops for the actively driven Subaru or police SUV. */
export function useCarEngineVoices(voice: CarVoiceMode) {
  useEffect(() => {
    if (voice === 'OFF' || typeof window === 'undefined') return
    const AudioCtx = window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    let tick = 0
    const interval = window.setInterval(() => {
      if (ctx.state === 'closed') return
      if (ctx.state === 'suspended') void ctx.resume()
      const now = ctx.currentTime
      if (voice === 'SUBARU_BOXER') {
        const osc1 = ctx.createOscillator(), osc2 = ctx.createOscillator()
        const filter = ctx.createBiquadFilter(), gain = ctx.createGain()
        const rev = tick % 16 >= 10 && tick % 16 <= 12
        const freq = rev ? 98 + (tick % 4) * 18 : tick % 2 === 0 ? 54 : 62
        osc1.type = 'sawtooth'; osc2.type = 'triangle'
        osc1.frequency.setValueAtTime(freq, now); osc2.frequency.setValueAtTime(freq * 1.5, now)
        filter.type = 'lowpass'; filter.frequency.setValueAtTime(rev ? 420 : 210, now)
        gain.gain.setValueAtTime(0.16, now); gain.gain.exponentialRampToValueAtTime(0.02, now + 0.11)
        osc1.connect(filter); osc2.connect(filter); filter.connect(gain); gain.connect(ctx.destination)
        osc1.start(now); osc2.start(now); osc1.stop(now + 0.12); osc2.stop(now + 0.12)
        if (tick % 16 === 13) {
          const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.16), ctx.sampleRate)
          const data = buffer.getChannelData(0)
          for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
          const noise = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), nGain = ctx.createGain()
          noise.buffer = buffer; bp.type = 'bandpass'; bp.frequency.setValueAtTime(3200, now)
          nGain.gain.setValueAtTime(0.14, now); nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15)
          noise.connect(bp); bp.connect(nGain); nGain.connect(ctx.destination); noise.start(now)
        }
      } else {
        const osc = ctx.createOscillator(), gain = ctx.createGain()
        osc.type = 'sawtooth'; osc.frequency.setValueAtTime(48, now)
        gain.gain.setValueAtTime(0.11, now); gain.gain.exponentialRampToValueAtTime(0.02, now + 0.12)
        osc.connect(gain); gain.connect(ctx.destination); osc.start(now); osc.stop(now + 0.13)
        if (tick % 12 === 0) {
          const siren = ctx.createOscillator(), sGain = ctx.createGain()
          siren.type = 'sine'; siren.frequency.setValueAtTime(680, now)
          siren.frequency.linearRampToValueAtTime(920, now + 0.25)
          siren.frequency.linearRampToValueAtTime(680, now + 0.5)
          sGain.gain.setValueAtTime(0.07, now); sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52)
          siren.connect(sGain); sGain.connect(ctx.destination); siren.start(now); siren.stop(now + 0.53)
        }
      }
      tick++
    }, 115)
    return () => { window.clearInterval(interval); void ctx.close() }
  }, [voice])
}
