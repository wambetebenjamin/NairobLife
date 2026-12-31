/**
 * The vehicle mount contract: pose in, undistorted transform out.
 *
 * Written after a bug of exactly this family was found in the hero car. `FeaturedVehicle` folded the
 * asset's facing half-turn into the *mount's yaw* (`rotation.set(pitch, yaw + π, 0, 'YXZ')`), which
 * under `YXZ` conjugates the pitch into the flipped frame and inverts it: on a 200 mm-per-metre
 * gradient the imported car pointed its nose 11 degrees *down* while every instanced car of the same
 * model pointed its nose 11 degrees up. Parked on flat ground the two agree perfectly, so nothing
 * showed until someone drove it. The fix is structural — the mount carries the pose, the visual group
 * carries the asset convention — and this file is what keeps it fixed.
 */
import { describe, expect, it } from 'vitest'
import {
  BoxGeometry,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from 'three'
import { VEHICLES } from '../../config/vehicles'
import { applyVehiclePose, composeVehicleMatrices, decomposeScale, distortion } from './vehiclePose'

/** Headings, gradients and leans: the ways a Nairobi street can be tilted under a car. */
const POSES = [
  { x: 12, y: 0, z: -8, yaw: 0, pitch: 0 },
  { x: 0, y: 1.5, z: 0, yaw: Math.PI / 2, pitch: 0.2 },
  { x: -40, y: 0.4, z: 22, yaw: 1.1, pitch: -0.15 },
  { x: 5, y: 0, z: 5, yaw: Math.PI, pitch: 0.08 },
  { x: 5, y: 0, z: 5, yaw: -2.6, pitch: -0.05 },
]

/** The hierarchy `FeaturedVehicle` renders: mount -> visual group (asset convention) -> model. */
function heroCar() {
  const mount = new Group()
  mount.name = 'cc0-featured-car'
  const visual = new Group()
  visual.name = 'cc0-featured-car-visual'
  visual.rotation.set(0, Math.PI, 0)
  const spec = VEHICLES.car
  // A box the size the car is specified at, placed as the asset is: x width, y from the ground up,
  // z length. The proportions of the shipped GLB are graded against the spec in
  // scripts/vehicle-asset.test.ts, which is the node-side half of this contract.
  const size = new Vector3(spec.width, spec.height, spec.length)
  const model = new Mesh(new BoxGeometry(size.x, size.y, size.z), new MeshBasicMaterial())
  model.position.y = size.y / 2
  visual.add(model)
  mount.add(visual)
  return { mount, visual, model, size }
}

describe('the vehicle mount', () => {
  it('locks its scale to exactly uniform, whatever it was before', () => {
    // The failure mode being guarded: a non-uniform scale reaching the group that carries the car, and
    // then inherited by everything measured against it — the seat, the headlight aim, the chase
    // camera. The mount refuses to hold scale at all, so there is nothing to inherit.
    const { mount, visual } = heroCar()
    for (const pose of POSES) {
      mount.scale.set(1.4, 0.62, 1.4) // a squashed car, from whatever source
      applyVehiclePose(mount, pose)
      expect(mount.scale.toArray(), `scale after yaw ${pose.yaw.toFixed(2)}`).toEqual([1, 1, 1])
      expect(visual.scale.toArray(), 'the visual group is not the mount').toEqual([1, 1, 1])
      mount.updateMatrixWorld(true)
      expect(distortion(mount.matrixWorld), 'a similarity, not a squash').toBeLessThan(1e-9)
      // `decompose` divides by the axis lengths, so it is exact only to float tolerance.
      for (const [axis, value] of decomposeScale(mount.matrixWorld).toArray().entries()) {
        expect(value, `mount scale axis ${axis}`).toBeCloseTo(1, 9)
      }
    }
  })

  it('preserves the model bounding proportions while driving', () => {
    // "Stretches/squashes" is a proportion claim, so measure proportions: the car's three edge lengths
    // along its own axes keep their ratios at every heading and gradient.
    const { mount, size } = heroCar()
    const source = [size.x, size.y, size.z]
    const matrix = new Matrix4()
    for (const pose of POSES) {
      applyVehiclePose(mount, pose, 0.1)
      mount.updateMatrixWorld(true)
      matrix.copy(mount.matrixWorld)
      const edges = [0, 1, 2].map((column) => {
        const axis = new Vector3().setFromMatrixColumn(matrix, column)
        return axis.length() * source[column]
      })
      const ratios = edges.map((edge) => edge / edges[2])
      const expected = source.map((edge) => edge / source[2])
      expect(ratios.map(round), `proportions at yaw ${pose.yaw.toFixed(2)}`).toEqual(
        expected.map(round),
      )
    }
    // Proof the check can fail: squash the mount the way the bug did, and the ratios move.
    mount.scale.set(1, 0.8, 1)
    mount.updateMatrixWorld(true)
    expect(distortion(mount.matrixWorld)).toBeGreaterThan(0.05)
  })

  it('is world-ready without anyone calling updateMatrixWorld by hand', () => {
    // The other worry in the report: a stale matrix leaving the rider where the car *was*. The
    // renderer updates the chain before drawing, and a same-frame reader uses getWorldPosition(),
    // which walks the ancestors itself — so no write site needs to remember a manual call.
    const { mount } = heroCar()
    const scene = new Group()
    scene.add(mount)
    applyVehiclePose(mount, { x: 30, y: 2, z: -14, yaw: 1.9, pitch: 0.1 })
    expect(mount.getWorldPosition(new Vector3()).toArray()).toEqual([30, 2, -14])
    const wanted = new Quaternion().setFromEuler(new Euler(0.1, 1.9, 0, 'YXZ'))
    expect(mount.getWorldQuaternion(new Quaternion()).angleTo(wanted)).toBeLessThan(1e-9)
  })
})

describe('both vehicle paths', () => {
  it('turn the same way on a slope', () => {
    // THE regression. The glTF hero car and the instanced procedural cars are the same model of car,
    // and a viewer compares them at a glance. The last block reconstructs the formulation this
    // replaced, so the inversion it caused stays pinned.
    const { mount, visual } = heroCar()
    for (const pose of POSES) {
      applyVehiclePose(mount, pose)
      mount.updateMatrixWorld(true)
      // Where the imported car's nose (+Z in its own file) and roof end up in the world.
      const nose = new Vector3(0, 0, 1).transformDirection(visual.matrixWorld)
      const up = new Vector3(0, 1, 0).transformDirection(visual.matrixWorld)
      // Where the instanced car's nose (-Z, the game's convention) and roof end up.
      const body = new Matrix4()
      composeVehicleMatrices(pose, 0, 0, new Matrix4(), body)
      const instancedNose = new Vector3(0, 0, -1).transformDirection(body)
      const instancedUp = new Vector3(0, 1, 0).transformDirection(body)

      expect(nose.toArray().map(round), `nose at yaw ${pose.yaw.toFixed(2)}`).toEqual(
        instancedNose.toArray().map(round),
      )
      expect(up.toArray().map(round), `roof at yaw ${pose.yaw.toFixed(2)}`).toEqual(
        instancedUp.toArray().map(round),
      )

      if (Math.abs(pose.pitch) > 0.01) {
        // The old mount: yaw + a baked half-turn, which flips the sign of pitch under YXZ.
        const old = new Group()
        old.rotation.set(pose.pitch, pose.yaw + Math.PI, 0, 'YXZ')
        const oldNose = new Vector3(0, 0, 1).applyQuaternion(old.quaternion)
        expect(oldNose.y, 'the shipped-until-now hero inverted pitch').toBeCloseTo(
          -instancedNose.y,
          6,
        )
        expect(oldNose.y).not.toBeCloseTo(instancedNose.y, 3)
      }
    }
  })

  it('writes instance matrices that cannot deform anything', () => {
    for (const pose of POSES) {
      const chassis = new Matrix4()
      const body = new Matrix4()
      composeVehicleMatrices(pose, 0.07, 0.2, chassis, body)
      for (const [name, matrix] of [
        ['chassis', chassis],
        ['body', body],
      ] as const) {
        expect(distortion(matrix), `${name} at yaw ${pose.yaw.toFixed(2)}`).toBeLessThan(1e-9)
        for (const [axis, value] of decomposeScale(matrix).toArray().entries()) {
          expect(value, `${name} scale axis ${axis}`).toBeCloseTo(1, 9)
        }
        expect(matrix.elements[12]).toBeCloseTo(pose.x, 6)
        expect(matrix.elements[14]).toBeCloseTo(pose.z, 6)
      }
      // The bodywork leans and the chassis follows the road: different matrices, same scale of one.
      expect(body.elements).not.toEqual(chassis.elements)
    }
  })
})

describe('the rider on an open seat', () => {
  it('sits on the vehicle without inheriting its frame as a squash', () => {
    // PlayerModel's boda seat: the figure is placed by world pose, and its limbs are individually
    // scaled boxes, so the contract has to hold all the way down that chain.
    const { mount } = heroCar()
    const rider = new Group()
    const hip = new Group()
    hip.position.y = 0.9
    const thigh = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial())
    thigh.scale.set(0.155, 0.46, 0.17)
    hip.add(thigh)
    rider.add(hip)
    mount.add(rider)

    for (const pose of POSES) {
      applyVehiclePose(mount, pose)
      applyVehiclePose(rider, pose, 0.12)
      expect(rider.scale.toArray(), 'the seat carries no scale').toEqual([1, 1, 1])
      mount.updateMatrixWorld(true)
      const intended = [0.155, 0.46, 0.17]
      expect(thigh.scale.toArray(), 'a limb keeps the proportions the artist set').toEqual(intended)
      // The limb's own scale is deliberately non-uniform — it is a box shaped into a thigh. What must
      // not happen is the vehicle frame *changing* it, so its world axis lengths have to still be
      // exactly those numbers: any inherited squash would show up here as a thigh that grew or shrank
      // when the rider got on the bike.
      for (const [column, length] of intended.entries()) {
        const axis = new Vector3().setFromMatrixColumn(thigh.matrixWorld, column).length()
        expect(axis, `thigh axis ${column} after riding`).toBeCloseTo(length, 9)
      }
    }
  })
})

function round(value: number): number {
  return Math.round(value * 1e6) / 1e6
}
