import { useEffect } from 'react'

interface StreetAudioOptions {
  enabled: boolean
  isNearStageOrNganya: boolean
  volume?: number
}

const CONDUCTOR_CALLS = [
  'Tao! Tao! Beba!',
  'Expressway direct, ingia haraka!',
  'Town! CBD! KICC stage!',
  'Rongai, Westlands, twende!',
  'Stage! Shuka haraka!',
]

/** Optional Nairobi street bed and browser-spoken matatu conductor calls. */
export function useNairobiStreetAudio({ enabled, isNearStageOrNganya, volume = 0.6 }: StreetAudioOptions) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    const AudioCtx = window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    const ctx = AudioCtx ? new AudioCtx() : null
    let callIndex = 0
    const interval = window.setInterval(() => {
      if (ctx?.state === 'suspended') void ctx.resume()
      if (isNearStageOrNganya && 'speechSynthesis' in window && !window.speechSynthesis.speaking) {
        const utterance = new SpeechSynthesisUtterance(CONDUCTOR_CALLS[callIndex++ % CONDUCTOR_CALLS.length])
        utterance.rate = 1.18
        utterance.pitch = 0.92
        utterance.volume = Math.max(0, Math.min(1, volume * 0.75))
        window.speechSynthesis.speak(utterance)
      }
      if (ctx && ctx.state !== 'closed' && Math.random() > 0.45) {
        const now = ctx.currentTime
        const horn = ctx.createOscillator(), gain = ctx.createGain()
        horn.type = 'sawtooth'
        horn.frequency.setValueAtTime(420, now)
        horn.frequency.setValueAtTime(520, now + 0.14)
        gain.gain.setValueAtTime(0.035 * volume, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28)
        horn.connect(gain); gain.connect(ctx.destination)
        horn.start(now); horn.stop(now + 0.3)
      }
    }, 6500)
    return () => {
      window.clearInterval(interval)
      if ('speechSynthesis' in window) window.speechSynthesis.cancel()
      if (ctx && ctx.state !== 'closed') void ctx.close()
    }
  }, [enabled, isNearStageOrNganya, volume])
}
