import { describe, expect, it } from 'vitest'
import { LIVERIES, LIVERY, VEHICLES, VEHICLE_KINDS } from '../../config/vehicles'
import { buildVehicleModel } from './vehicleModels'

describe('vehicle models and liveries', () => {
  it.each(VEHICLE_KINDS)(
    'builds finite, indexed geometry and correctly sized wheels for %s',
    (kind) => {
      const model = buildVehicleModel(kind)
      const positions = model.body.getAttribute('position')
      const paint = model.body.getAttribute('paint')
      const lamp = model.body.getAttribute('lamp')
      expect(model.body.index?.count).toBeGreaterThan(0)
      expect(positions.array.every(Number.isFinite)).toBe(true)
      expect(paint.count).toBe(positions.count)
      expect(lamp.count).toBe(positions.count)
      // Two wheels is what `track: 0` says, not which kind it is: a superbike and a boda share the
      // balance rule, and a new two-wheeler must not need this line edited.
      expect(model.wheels).toHaveLength(VEHICLES[kind].track === 0 ? 2 : 4)
      for (const wheel of model.wheels) {
        expect(Math.abs(wheel.forward)).toBeLessThan(VEHICLES[kind].length / 2)
        expect(Math.abs(wheel.x)).toBeLessThan(VEHICLES[kind].width / 2)
      }
      model.body.dispose()
    },
  )

  it('puts the superbike bodywork where its rider rig says the contacts are', () => {
    // The rig in config/vehicles.ts is what rider IK solves against, and the model is what the player
    // sees. They are written in two files with one shared meaning — `forward` is ahead, and ahead in
    // model space is −z — and getting the sign wrong is the bug that made the uploaded bodas drive
    // backwards. So the bars, the seat and the pegs are measured against the rig here.
    const spec = VEHICLES.superbike
    const model = buildVehicleModel('superbike')
    const position = model.body.getAttribute('position')
    const box = {
      minX: Infinity,
      maxX: -Infinity,
      minZ: Infinity,
      maxZ: -Infinity,
      maxY: -Infinity,
    }
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i)
      const y = position.getY(i)
      const z = position.getZ(i)
      box.minX = Math.min(box.minX, x)
      box.maxX = Math.max(box.maxX, x)
      box.minZ = Math.min(box.minZ, z)
      box.maxZ = Math.max(box.maxZ, z)
      box.maxY = Math.max(box.maxY, y)
    }
    // The grips reach at least as far out as the hands, and the bars are ahead of the saddle.
    expect(box.maxX).toBeGreaterThanOrEqual(spec.rider.spread)
    expect(box.minZ).toBeLessThanOrEqual(-spec.rider.hands[2])
    expect(box.maxZ).toBeGreaterThanOrEqual(-spec.rider.hips[2])
    // Nose ahead of the front wheel, tail behind the rear one, and no taller than the box says.
    expect(box.minZ).toBeLessThan(-spec.wheelbase / 2)
    expect(box.maxZ).toBeGreaterThan(spec.wheelbase / 2)
    // The box's roof is what a player lands on, so the bodywork has to reach it; only the screen and
    // the mirrors may draw above, the same way the uploaded bodas do.
    expect(box.maxY).toBeLessThanOrEqual(spec.height + 0.06)
    expect(box.maxY).toBeGreaterThan(spec.height - 0.1)
    // A bike, not a car: two wheels, on the centre line, and narrower than it is long.
    expect(model.wheels.map((wheel) => wheel.x)).toEqual([0, 0])
    expect(spec.length / spec.width).toBeGreaterThan(2.5)
    model.body.dispose()
  })

  it('marks nganya accent trim and decorative lamps for the livery shader', () => {
    const model = buildVehicleModel('nganya')
    expect(Array.from(model.body.getAttribute('paint').array)).toContain(2)
    expect(Array.from(model.body.getAttribute('lamp').array)).toContain(3)
    expect(LIVERIES.nganya.every((livery) => livery.pattern !== LIVERY.plain)).toBe(true)
    model.body.dispose()
  })
})
