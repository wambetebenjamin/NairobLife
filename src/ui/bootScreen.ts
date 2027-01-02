/**
 * Drives the loading screen that index.html ships as plain HTML (so it is visible
 * before this code has even downloaded).
 *
 * Two things happen here on a timer, because the screen has to feel alive while a phone is
 * still pulling the city down: the bar fills with the real load progress and prints the
 * percentage, and a Nairobi tip rotates. The tips come from the same bilingual table the UI
 * uses, and the language is read out of the saved settings — which is why this file goes to
 * localStorage directly instead of waiting for React and `gameStore` to exist.
 */
import { LOADING_TIPS, loadingTip } from '../config/strings'
import type { Language } from '../config/strings'

const element = (id: string) => document.getElementById(id)

/** The key `state/gameStore.ts` persists under. Keep the two in step. */
const SETTINGS_KEY = 'kanairo-settings'

/** How long a tip stays up. Long enough to read twice on a slow connection. */
const TIP_SECONDS = 4200

let tipTimer: number | undefined
let tipIndex = Math.floor(Math.random() * LOADING_TIPS.length)

/**
 * The language the player last chose, without importing the store.
 *
 * The boot screen is on screen before `gameStore` has mounted, and it is the one part of the UI
 * that must already be saying something true. A saved file that cannot be parsed is not a reason
 * to show nothing, so every failure here answers 'en'.
 */
export function savedLanguage(): Language {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY)
    if (!raw) return 'en'
    const parsed = JSON.parse(raw) as { state?: { settings?: { language?: unknown } } }
    const language = parsed.state?.settings?.language
    return language === 'sheng' ? 'sheng' : 'en'
  } catch {
    return 'en'
  }
}

function showTip(): void {
  const tip = element('boot-tip')
  if (tip) tip.textContent = loadingTip(savedLanguage(), tipIndex++ % LOADING_TIPS.length)
}

export function startBootTips(): void {
  if (tipTimer !== undefined) return
  showTip()
  tipTimer = window.setInterval(showTip, TIP_SECONDS * 1000)
}

export function setBootProgress(value: number, label: string): void {
  const clamped = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
  const bar = element('boot-bar')
  // A hair of width even at zero, so the bar reads as a bar and not as a broken element.
  if (bar) bar.style.width = `${Math.max(4, Math.round(clamped * 100))}%`
  const percent = element('boot-percent')
  if (percent) percent.textContent = `${Math.round(clamped * 100)}%`
  const status = element('boot-status')
  if (status && label) status.textContent = label
}

export function showBootError(message: string, onRetry: () => void): void {
  const boot = element('boot')
  if (!boot) return
  boot.classList.add('boot--error')
  setBootProgress(1, 'Something went wrong')
  const tip = element('boot-tip')
  if (tip) tip.textContent = message
  window.clearInterval(tipTimer)
  tipTimer = undefined
  if (!boot.querySelector('.boot__retry')) {
    const button = document.createElement('button')
    button.className = 'boot__retry'
    button.textContent = 'Try again'
    button.onclick = () => {
      button.remove()
      boot.classList.remove('boot--error')
      onRetry()
    }
    boot.querySelector('.boot__inner')?.append(button)
  }
}

export function hideBoot(): void {
  const boot = element('boot')
  if (!boot) return
  window.clearInterval(tipTimer)
  tipTimer = undefined
  boot.classList.add('boot--done')
  window.setTimeout(() => boot.remove(), 700)
}
