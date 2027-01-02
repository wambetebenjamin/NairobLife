/**
 * The wallet, and what a save file is allowed to say about it.
 *
 * Money is the first thing in this store that a player can lose, and the first number a hand-edited
 * `localStorage` entry could inflate. Both directions are checked here: the derived coin count, and
 * the handful of shapes `pay` will accept. The rest of the store is screen state, and a bug there is
 * a panel in the wrong place; a bug here is a score.
 */
import { describe, expect, it } from 'vitest'
import { SHILLINGS_PER_COIN, coinsOf, useGame, walletOf } from './gameStore'

describe('coins', () => {
  it('are whole hundreds, never fewer', () => {
    expect(coinsOf(0)).toBe(0)
    expect(coinsOf(99)).toBe(0)
    expect(coinsOf(SHILLINGS_PER_COIN)).toBe(1)
    expect(coinsOf(1_240)).toBe(12)
    expect(coinsOf(1_299)).toBe(12)
  })

  it('cannot be talked into a negative or a NaN', () => {
    expect(coinsOf(-500)).toBe(0)
    expect(coinsOf(Number.NaN)).toBe(0)
    expect(coinsOf(Number.POSITIVE_INFINITY)).toBe(0)
  })
})

describe('a wallet read off storage', () => {
  it('keeps only a number it can trust', () => {
    expect(walletOf(undefined)).toEqual({ shillings: 0 })
    expect(walletOf(null)).toEqual({ shillings: 0 })
    expect(walletOf('money')).toEqual({ shillings: 0 })
    expect(walletOf({ shillings: -3 })).toEqual({ shillings: 0 })
    expect(walletOf({ shillings: 12.5 })).toEqual({ shillings: 0 })
    expect(walletOf({ shillings: Number.MAX_SAFE_INTEGER + 1 })).toEqual({ shillings: 0 })
    expect(walletOf({ shillings: 4_320 })).toEqual({ shillings: 4_320 })
  })
})

describe('paying a fare', () => {
  const clean = () => useGame.setState({ wallet: { shillings: 0 } })

  it('adds whole shillings and nothing else', () => {
    clean()
    useGame.getState().pay(260)
    expect(useGame.getState().wallet.shillings).toBe(260)
    useGame.getState().pay(45.6)
    expect(useGame.getState().wallet.shillings).toBe(306)
    useGame.getState().pay(-1_000)
    useGame.getState().pay(Number.NaN)
    expect(useGame.getState().wallet.shillings, 'a payout cannot take money back').toBe(306)
  })

  it('leaves the rest of the store alone', () => {
    clean()
    const phase = useGame.getState().phase
    useGame.getState().pay(100)
    expect(useGame.getState().phase).toBe(phase)
    expect(coinsOf(useGame.getState().wallet.shillings)).toBe(1)
  })
})
