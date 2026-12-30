import { describe, expect, it } from 'vitest'
import { Group, Quaternion, Vector3 } from 'three'
import { lockVehicleRootScale, vehicleFitMatrix } from './vehicleFit'

describe('uploaded vehicle visual fit', () => {
  it('locks the vehicle mount root to unit scale and preserves fitted body proportions', () => {
    const vehicleRoot = new Group()
    vehicleRoot.scale.set(1.8, 0.7, 1.2)
    lockVehicleRootScale(vehicleRoot)
    expect(vehicleRoot.scale.toArray()).toEqual([1, 1, 1])

    const sourceWidth = 2.1
    const sourceLength = 5.4
    const fit = vehicleFitMatrix(4.8, 1.9, sourceWidth, sourceLength, 1.08)
    const position = new Vector3()
    const rotation = new Quaternion()
    const scale = new Vector3()
    fit.decompose(position, rotation, scale)

    expect(scale.x).toBeCloseTo(scale.y)
    expect(scale.y).toBeCloseTo(scale.z)
    const fittedWidth = sourceWidth * scale.x
    const fittedLength = sourceLength * scale.z
    expect(fittedWidth / fittedLength).toBeCloseTo(sourceWidth / sourceLength)
  })
})
