import { describe, expect, it } from 'vitest'
import { VEHICLES } from './vehicles'
import { PLAYER } from './game'

describe('vehicle scale against the metre-based player capsule', () => {
  it('keeps an SUV close to a real Prado/patrol-SUV footprint', () => {
    const suv = VEHICLES.car
    expect(suv.length).toBeGreaterThan(4.7)
    expect(suv.length).toBeLessThan(5.1)
    expect(suv.width).toBeGreaterThan(1.8)
    expect(suv.width).toBeLessThan(2.0)
    expect(suv.height).toBeGreaterThan(1.7)
    expect(suv.height).toBeLessThan(2.0)
    expect(suv.height / PLAYER.height).toBeGreaterThan(0.95)
    expect(suv.height / PLAYER.height).toBeLessThan(1.15)
    expect(suv.length / suv.width).toBeGreaterThan(2.3)
  })

  it('keeps 14-seat matatus and nganyas visibly larger than a person and SUV', () => {
    const matatu = VEHICLES.matatu
    const nganya = VEHICLES.nganya
    expect(matatu.length).toBeGreaterThan(VEHICLES.car.length)
    expect(matatu.height).toBeGreaterThan(PLAYER.height * 1.4)
    expect(nganya.length).toBeGreaterThan(matatu.length)
    expect(nganya.height).toBeGreaterThan(matatu.height)
    expect(nganya.width).toBeGreaterThan(VEHICLES.car.width)
  })

  it('keeps a boda physically smaller than the player in length and height', () => {
    const boda = VEHICLES.boda
    expect(boda.length).toBeGreaterThan(1.8)
    expect(boda.length).toBeLessThan(2.3)
    expect(boda.height).toBeLessThan(PLAYER.height)
    expect(boda.width).toBeLessThan(VEHICLES.car.width)
  })
})
