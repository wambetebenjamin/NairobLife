/**
 * UI-facing game state: which screen is showing, the loaded zone, and the player's
 * settings (saved to localStorage). Per-frame state lives in runtime.ts instead.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Language } from '../config/strings'
import type { CarVoiceMode } from '../audio/useCarEngineVoices'
import type { VehicleKind } from '../config/vehicles'
import type { LoadedZone } from '../world/zone/loadZone'

/**
 * loading -> menu -> playing <-> paused
 *
 * `loading` covers the map download and physics start-up. The 3D scene is already
 * running behind the menu, so "Free Roam" starts instantly.
 */
export type Phase = 'loading' | 'menu' | 'playing' | 'paused'

export type Quality = 'auto' | 'high' | 'medium' | 'low'
export type Haze = 'clear' | 'hazy' | 'dusty'
/** Weather follows the real calendar by default: wet in the rains, dry between them. */
export type WeatherSetting = 'season' | 'long-rains' | 'short-rains' | 'off'
export type CameraMode = 'third' | 'first'

export const QUALITY_ORDER: readonly Quality[] = ['auto', 'high', 'medium', 'low']
export const HAZE_ORDER: readonly Haze[] = ['clear', 'hazy', 'dusty']
export const WEATHER_ORDER: readonly WeatherSetting[] = [
  'season',
  'long-rains',
  'short-rains',
  'off',
]

export type PlayerCarModel = 'bugatti' | 'player_hypercar' | 'customizable_hypercar'

export interface Settings {
  /** Chosen appearance for the car the player drives. */
  playerCarModel: PlayerCarModel
  quality: Quality
  haze: Haze
  weather: WeatherSetting
  language: Language
  /** Multiplier on look speed, 0.3 .. 3. */
  sensitivity: number
  invertY: boolean
  showHud: boolean
  /** Master volume, 0..1. Sound is off at 0 and can be muted outright. */
  volume: number
  muted: boolean
  cameraMode: CameraMode
  reduceMotion: boolean
  largeHud: boolean
  colourBlindMap: boolean
}

const DEFAULT_SETTINGS: Settings = {
  playerCarModel: 'player_hypercar',
  quality: 'auto',
  // Nairobi's dry seasons hang a soft haze over the city; it is also kind to the frame rate.
  haze: 'hazy',
  // Real seasons: the long rains from late March, the short rains from late October.
  weather: 'season',
  language: 'en',
  sensitivity: 1,
  invertY: false,
  showHud: true,
  // Quiet by default: a city is loud, and a browser game that shouts on load is worse.
  volume: 0.6,
  muted: false,
  cameraMode: 'third',
  reduceMotion: false,
  largeHud: false,
  colourBlindMap: false,
}

export interface Toast {
  id: number
  text: string
}

/**
 * What the player has earned in the CBD, in Kenyan shillings.
 *
 * One number is stored, because a shilling is the only thing a fare is really paid in. The coin
 * count the HUD prints is derived from it (`coinsOf`): a coin is a hundred bob, the same way the
 * city counts a large note. Keeping both would be two numbers that can disagree.
 */
export interface Wallet {
  shillings: number
}

/** One coin is this many shillings. Chosen so a cross-town fare is a handful of coins. */
export const SHILLINGS_PER_COIN = 100

/**
 * The coin count a wallet is worth, rounded down: no fractional coins, no negative coins, and no
 * NaN escaping into a readout — a figure the HUD prints has to be a number a player can read.
 */
export function coinsOf(shillings: number): number {
  if (!Number.isFinite(shillings)) return 0
  return Math.max(0, Math.floor(shillings / SHILLINGS_PER_COIN))
}

/** A wallet read off storage, where anything can have been written by hand. */
export function walletOf(saved: unknown): Wallet {
  const shillings = (saved as Partial<Wallet> | undefined)?.shillings
  return { shillings: Number.isSafeInteger(shillings) && shillings! >= 0 ? shillings! : 0 }
}

/** A vehicle as the HUD needs to know it: what it is and, for a matatu, where it runs. */
/** What a lift offers the player standing in front of it. See `nearLift`. */
export interface LiftOffer {
  /** Which end of the shaft the cab is at: 0 the street, `floors` the roof. */
  floor: number
  /** The highest floor the building lets anybody out at. */
  floors: number
  /** Where the next ride is going, which PageUp/PageDown change. */
  destination: number
}

export interface VehicleTag {
  kind: VehicleKind
  /** Nganyas: what this one is called. */
  name?: string
  label?: string
}

interface GameState {
  phase: Phase
  zone: LoadedZone | null
  /** The world has rendered at least once with physics running. */
  sceneReady: boolean
  loadError: string | null
  settings: Settings
  /** A touch has been seen: show on-screen controls. */
  touch: boolean
  pointerLocked: boolean
  teleportOpen: boolean
  settingsOpen: boolean
  /** A black overlay that hides camera cuts (teleports, starting a game). */
  curtain: boolean
  /** The vehicle the player is driving, if any. (Which one, and where, is in runtime.ts.) */
  driving: VehicleTag | null
  /** A vehicle close enough to get into, for the "press F" prompt. */
  nearVehicle: VehicleTag | null
  /**
   * The KICC lift the player is standing at, for the "press E" prompt. The cab, not the shaft:
   * the doors have to be open and the floor has to be the one the player is on.
   */
  nearLift: LiftOffer | null
  /** UI label for an in-progress guided ride. */
  ride: { from: string; to: string } | null
  /** Procedural bass synth for the active Nganya ride. */
  nganyaMusic: boolean
  droneTourActive: boolean
  /** The Talanta Stadium guided tour: ribs, gate, tunnel, turf, canopy. */
  groundTourActive: boolean
  carVoice: CarVoiceMode
  streetAudioEnabled: boolean
  /** Load progress, 0..1, and what is being loaded, for the loading screen. */
  progress: { value: number; label: string }
  /** Money earned on CBD fares and deliveries. Saved on this device, like the settings. */
  wallet: Wallet
  toasts: Toast[]
  /**
   * What "auto" quality currently resolves to. Starts from a guess about the device and
   * steps down if the frame rate struggles.
   */
  autoQuality: Exclude<Quality, 'auto'>

  setZone: (zone: LoadedZone) => void
  setSceneReady: () => void
  setLoadError: (message: string | null) => void
  setPhase: (phase: Phase) => void
  setTouch: (touch: boolean) => void
  setPointerLocked: (locked: boolean) => void
  setTeleportOpen: (open: boolean) => void
  setSettingsOpen: (open: boolean) => void
  setCurtain: (on: boolean) => void
  setDriving: (vehicle: VehicleTag | null) => void
  setNearVehicle: (vehicle: VehicleTag | null) => void
  setNearLift: (lift: LiftOffer | null) => void
  setRide: (ride: { from: string; to: string } | null) => void
  setNganyaMusic: (playing: boolean) => void
  setDroneTourActive: (active: boolean) => void
  setGroundTourActive: (active: boolean) => void
  setCarVoice: (voice: CarVoiceMode) => void
  setStreetAudioEnabled: (enabled: boolean) => void
  setProgress: (value: number, label: string) => void
  /**
   * Add a fare to the wallet, in shillings. Only whole, positive amounts count, so a caller that
   * worked a payout out from a distance cannot subtract money by accident.
   */
  pay: (shillings: number) => void
  updateSettings: (patch: Partial<Settings>) => void
  setAutoQuality: (quality: Exclude<Quality, 'auto'>) => void
  toast: (text: string) => void
  dismissToast: (id: number) => void
}

/** What survives a reload: how the game looks, and what the fares earned. */
interface Persisted {
  settings: Settings
  wallet: Wallet
}

let nextToastId = 1

function guessQuality(): Exclude<Quality, 'auto'> {
  if (typeof window === 'undefined') return 'high'
  const coarse = window.matchMedia?.('(pointer: coarse)').matches
  const cores = navigator.hardwareConcurrency ?? 4
  if (coarse) return cores >= 8 ? 'medium' : 'low'
  return cores <= 4 ? 'medium' : 'high'
}

export const useGame = create<GameState>()(
  persist(
    (set) => ({
      phase: 'loading',
      zone: null,
      sceneReady: false,
      loadError: null,
      settings: DEFAULT_SETTINGS,
      touch: false,
      pointerLocked: false,
      teleportOpen: false,
      settingsOpen: false,
      curtain: false,
      driving: null,
      nearVehicle: null,
      nearLift: null,
      ride: null,
      nganyaMusic: false,
      droneTourActive: false,
      groundTourActive: false,
      carVoice: 'OFF',
      streetAudioEnabled: false,
      progress: { value: 0, label: '' },
      wallet: { shillings: 0 },
      toasts: [],
      autoQuality: guessQuality(),

      setZone: (zone) => set({ zone }),
      setSceneReady: () =>
        set((state) => ({
          sceneReady: true,
          phase: state.phase === 'loading' ? 'menu' : state.phase,
        })),
      setLoadError: (loadError) => set({ loadError }),
      setPhase: (phase) =>
        set(
          phase === 'playing'
            ? { phase, settingsOpen: false }
            : { phase, teleportOpen: false, settingsOpen: false },
        ),
      setTouch: (touch) => set({ touch }),
      setPointerLocked: (pointerLocked) => set({ pointerLocked }),
      setTeleportOpen: (teleportOpen) => set({ teleportOpen }),
      setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
      setCurtain: (curtain) => set({ curtain }),
      setDriving: (driving) => set({ driving, nearVehicle: null, nearLift: null }),
      setNearVehicle: (nearVehicle) => set({ nearVehicle }),
      setNearLift: (nearLift) => set({ nearLift }),
      setRide: (ride) => set({ ride, nearVehicle: null, nearLift: null }),
      setNganyaMusic: (nganyaMusic) => set({ nganyaMusic }),
      setDroneTourActive: (droneTourActive) => set({ droneTourActive }),
      setGroundTourActive: (groundTourActive) => set({ groundTourActive }),
      setCarVoice: (carVoice) => set({ carVoice }),
      setStreetAudioEnabled: (streetAudioEnabled) => set({ streetAudioEnabled }),
      setProgress: (value, label) => set({ progress: { value, label } }),
      pay: (shillings) =>
        set((state) => ({
          wallet: {
            shillings:
              state.wallet.shillings +
              (Number.isFinite(shillings) ? Math.max(0, Math.round(shillings)) : 0),
          },
        })),
      updateSettings: (patch) => set((state) => ({ settings: { ...state.settings, ...patch } })),
      setAutoQuality: (autoQuality) => set({ autoQuality }),
      toast: (text) =>
        set((state) => ({ toasts: [...state.toasts.slice(-2), { id: nextToastId++, text }] })),
      dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
    }),
    {
      name: 'kanairo-settings',
      // Version 2 added the wallet. An older payload has settings only, which is fine: every field
      // is checked on the way in by `merge`, so a half-written save cannot break the game.
      version: 2,
      partialize: (state): Persisted => ({ settings: state.settings, wallet: state.wallet }),
      migrate: (saved) => (saved ?? {}) as Partial<Persisted> as Persisted,
      merge: (saved, current) => {
        const stored = (saved ?? {}) as Partial<Persisted>
        return {
          ...current,
          settings: { ...DEFAULT_SETTINGS, ...(stored.settings ?? {}) },
          wallet: walletOf(stored.wallet),
        }
      },
    },
  ),
)

/** The quality level actually in effect. */
export function useQuality(): Exclude<Quality, 'auto'> {
  return useGame((state) =>
    state.settings.quality === 'auto' ? state.autoQuality : state.settings.quality,
  )
}

export function cycle<T>(order: readonly T[], current: T): T {
  return order[(order.indexOf(current) + 1) % order.length]
}
