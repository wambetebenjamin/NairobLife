/**
 * The words the game says, checked against the keys it actually binds and the languages it claims.
 *
 * `src/input/prompts.test.ts` already refuses a UI string that tells a player to press a key nobody
 * bound. That check only walks the main table, which is why the loading tips — added later, and the
 * copy most likely to be written while looking at a feature rather than at `config/controls.ts` —
 * are checked here, in both languages, along with the promise that Sheng mode has something to say.
 */
import { describe, expect, it } from 'vitest'
import { boundKeyLabels } from '../input/prompts'
import {
  LANGUAGES,
  LOADING_TIPS,
  STRING_KEYS,
  loadingTip,
  translate,
  type Language,
  type StringKey,
} from './strings'

/** The keys the fare loop and the dropped pin promised, in both voices. */
const ACTIVITY_KEYS: StringKey[] = [
  'fares',
  'faresEyebrow',
  'faresHint',
  'faresStart',
  'faresStop',
  'faresOn',
  'faresOff',
  'faresPickup',
  'faresDrop',
  'faresAboard',
  'faresRing',
  'faresPaid',
  'faresStopped',
  'faresEarned',
  'wallet',
  'coins',
  'gpsPin',
  'gpsSet',
  'gpsClear',
  'gpsHint',
  'gpsTo',
  'gpsOffMap',
  'gpsLost',
]

/** A key named in a tip: `Press G`, `press E`, `Bonyeza V`. */
function keysNamed(text: string): string[] {
  return [...text.matchAll(/\b(?:Press|press|Bonyeza|bonyeza)\s+([A-Za-z][A-Za-z0-9]*)/g)].map(
    (match) => match[1]!,
  )
}

describe('loading tips', () => {
  it('are worth rotating through', () => {
    expect(LOADING_TIPS.length).toBeGreaterThanOrEqual(10)
    expect(new Set(LOADING_TIPS.map((tip) => tip.en)).size).toBe(LOADING_TIPS.length)
  })

  it('say the same thing twice, once in each voice', () => {
    // A tip that was only written in English is a tip that vanishes for a Sheng player, and the
    // rotation then looks broken rather than translated.
    for (const [index, tip] of LOADING_TIPS.entries()) {
      expect(tip.en.trim().length, `tip ${index} has no English`).toBeGreaterThan(20)
      expect(tip.sheng.trim().length, `tip ${index} has no Sheng`).toBeGreaterThan(20)
      expect(tip.sheng, `tip ${index} is untranslated`).not.toBe(tip.en)
      // Long enough to be worth reading, short enough to fit two lines on a phone in landscape.
      expect(tip.en.length, `tip ${index} is too long`).toBeLessThan(120)
      expect(tip.sheng.length, `tip ${index} is too long`).toBeLessThan(130)
    }
  })

  it('name only keys the game listens for', () => {
    const labels = new Set(boundKeyLabels())
    for (let index = 0; index < LOADING_TIPS.length; index++) {
      for (const language of ['en', 'sheng'] as Language[]) {
        for (const key of keysNamed(loadingTip(language, index))) {
          expect(labels, `${language} tip ${index} says "${key}"`).toContain(key)
        }
      }
    }
  })

  it('talk about the features this game has', () => {
    const all = LOADING_TIPS.map((tip) => tip.en).join(' ')
    // The three the brief asked for, in words a first-time player can act on.
    expect(all).toMatch(/Nganya/)
    expect(all).toMatch(/KICC/)
    expect(all).toMatch(/Boxer/)
    // And the loop this feature added, so the loading screen is not advertising a different game.
    expect(all).toMatch(/fare/i)
    expect(all).toMatch(/pin/i)
  })

  it('rotate, wrap, and never run off the end', () => {
    const first = loadingTip('en', 0)
    expect(first).toBe(LOADING_TIPS[0]!.en)
    expect(loadingTip('en', LOADING_TIPS.length)).toBe(first)
    // A negative or fractional index is a caller bug, and the guard reads it as its magnitude
    // rather than answering undefined: the boot screen's rotation must always have a sentence.
    expect(loadingTip('sheng', -3)).toBe(LOADING_TIPS[3]!.sheng)
    expect(loadingTip('en', 99.7)).toBe(LOADING_TIPS[99 % LOADING_TIPS.length]!.en)
  })
})

describe('the activity copy', () => {
  it('has an English line for everything the fare and pin screens print', () => {
    for (const key of ACTIVITY_KEYS) {
      expect(STRING_KEYS, `${key} is not in the table`).toContain(key)
      expect(translate('en', key).trim().length, `${key} is empty`).toBeGreaterThan(1)
    }
  })

  it('is not English pretending to be Sheng', () => {
    for (const key of ACTIVITY_KEYS) {
      const sheng = translate('sheng', key)
      expect(sheng.trim().length, `${key} has no Sheng at all`).toBeGreaterThan(1)
      expect(sheng, `${key} falls back to English`).not.toBe(translate('en', key))
    }
  })

  it('still offers the languages the settings list', () => {
    expect(LANGUAGES.map((language) => language.id)).toEqual(['en', 'sheng'])
    for (const key of STRING_KEYS) {
      for (const { id } of LANGUAGES) expect(translate(id, key).length).toBeGreaterThan(0)
    }
  })
})
