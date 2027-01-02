/**
 * The loading screen's own rules: the bar's number, and which voice the tips are in.
 *
 * `index.html` ships the boot screen as static markup so it is on screen before any of this
 * downloads, which means these functions talk to `document` directly. There is no browser in this
 * test environment, so a small enough piece of one is stood up here — a handful of nodes by id, and
 * a `localStorage` that can hold a valid save, a broken one, or nothing at all. What is worth
 * proving is that the percentage tracks the progress it is handed, and that a save file nobody can
 * parse still gets a tip instead of a blank paragraph.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LOADING_TIPS } from '../config/strings'
import { savedLanguage, setBootProgress, startBootTips } from './bootScreen'

interface FakeNode {
  textContent: string
  style: Record<string, string>
}

const nodes = new Map<string, FakeNode>()
const store = new Map<string, string>()
let intervals = 0
/** The rotation callback the module handed to `setInterval`, so a test can ring it by hand. */
let tick: (() => void) | null = null

const realWindow = (globalThis as { window?: unknown }).window
const realDocument = (globalThis as { document?: unknown }).document

beforeEach(() => {
  nodes.clear()
  for (const id of ['boot-tip', 'boot-bar', 'boot-percent', 'boot-status']) {
    nodes.set(id, { textContent: '', style: {} })
  }
  store.clear()
  intervals = 0
  ;(globalThis as { document?: unknown }).document = {
    getElementById: (id: string) => nodes.get(id) ?? null,
  }
  ;(globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    },
    setInterval: (fn: () => void) => {
      intervals++
      tick = fn
      return intervals
    },
    clearInterval: () => {},
  }
})

afterEach(() => {
  const g = globalThis as { window?: unknown; document?: unknown }
  g.window = realWindow
  g.document = realDocument
})

const text = (id: string): string => nodes.get(id)?.textContent ?? ''
const width = (): string => nodes.get('boot-bar')?.style.width ?? ''

describe('the progress bar', () => {
  it('counts from 0 to 100 as the city arrives', () => {
    setBootProgress(0, 'Downloading the city')
    expect(text('boot-percent')).toBe('0%')
    expect(text('boot-status')).toBe('Downloading the city')
    setBootProgress(0.42, 'Raising the skyline')
    expect(text('boot-percent')).toBe('42%')
    setBootProgress(0.78, 'Starting the engine')
    expect(text('boot-percent')).toBe('78%')
    setBootProgress(1, 'Karibu Nairobi')
    expect(text('boot-percent')).toBe('100%')
    expect(width()).toBe('100%')
  })

  it('never reports a number the screen cannot show', () => {
    setBootProgress(4.2, 'Later')
    expect(text('boot-percent')).toBe('100%')
    setBootProgress(-1, 'Earlier')
    expect(text('boot-percent')).toBe('0%')
    setBootProgress(Number.NaN, 'Garbage')
    expect(text('boot-percent')).toBe('0%')
    expect(width()).toBe('4%')
  })

  it('shows the load label, and keeps the last one when the next is empty', () => {
    setBootProgress(0.1, 'Paving the streets')
    expect(text('boot-status')).toBe('Paving the streets')
    setBootProgress(0.2, '')
    expect(text('boot-status')).toBe('Paving the streets')
    expect(text('boot-percent')).toBe('20%')
  })
})

describe('the tips', () => {
  it('start straight away, and only once', () => {
    startBootTips()
    expect(text('boot-tip').length).toBeGreaterThan(10)
    expect(intervals).toBe(1)
    startBootTips()
    // A second call must not stack a timer: React's StrictMode runs the effect twice in development,
    // and two timers would make the text change every other tick.
    expect(intervals).toBe(1)
  })

  it('walk the whole table, then start again', () => {
    startBootTips()
    expect(tick, 'nothing was scheduled to rotate the tips').toBeTypeOf('function')
    const shown: string[] = []
    // One full pass plus a step: every tip must appear exactly once, and the rotation must wrap
    // instead of running off the end into an undefined string.
    for (let index = 0; index <= LOADING_TIPS.length; index++) {
      tick!()
      shown.push(text('boot-tip'))
    }
    const english = LOADING_TIPS.map((tip) => tip.en)
    expect(new Set(shown).size, 'the rotation repeats itself early').toBe(LOADING_TIPS.length)
    for (const line of shown) expect(english).toContain(line)
    expect(shown[shown.length - 1]).toBe(shown[0])
  })

  it('switch language with the settings, without a reload', () => {
    startBootTips()
    tick!()
    expect(LOADING_TIPS.map((tip) => tip.en)).toContain(text('boot-tip'))
    store.set('kanairo-settings', JSON.stringify({ state: { settings: { language: 'sheng' } } }))
    tick!()
    expect(LOADING_TIPS.map((tip) => tip.sheng)).toContain(text('boot-tip'))
  })

  it('are in the language the settings asked for', () => {
    expect(savedLanguage()).toBe('en')
    store.set('kanairo-settings', JSON.stringify({ state: { settings: { language: 'sheng' } } }))
    expect(savedLanguage()).toBe('sheng')
  })

  it('survive a settings file that is not one', () => {
    for (const junk of ['', '{', 'null', '[]', '{"state":null}', '{"state":{"settings":1}}']) {
      store.set('kanairo-settings', junk)
      expect(savedLanguage(), junk).toBe('en')
    }
    // An unknown language is not Sheng either, and must not fall through to a blank tip.
    store.set('kanairo-settings', JSON.stringify({ state: { settings: { language: 'fr' } } }))
    expect(savedLanguage()).toBe('en')
  })
})
