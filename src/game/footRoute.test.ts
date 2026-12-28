import { describe, expect, it } from 'vitest'
import { createFootRoute } from './footRoute'
import { buildRoadGraph, type RoadGraph } from '../vehicles/traffic/graph'
import { loadBakedZone } from '../testing/zoneFixture'
import { ZoneIndex } from '../world/zone/zoneIndex'
import { CITY_STOP_WORLD } from './cityChallenge'

const graph: RoadGraph = {
  edges: [
    {
      ax: 0,
      az: 0,
      bx: 10,
      bz: 0,
      length: 10,
      width: 8,
      lanes: 2,
      oneWay: true,
      from: 'a',
      to: 'b',
      stage: false,
    },
    {
      ax: 10,
      az: 0,
      bx: 10,
      bz: 10,
      length: 10,
      width: 8,
      lanes: 2,
      oneWay: true,
      from: 'b',
      to: 'c',
      stage: false,
    },
    {
      ax: 0,
      az: 0,
      bx: 0,
      bz: 20,
      length: 20,
      width: 8,
      lanes: 2,
      oneWay: false,
      from: 'a',
      to: 'd',
      stage: false,
    },
    {
      ax: 0,
      az: 20,
      bx: 10,
      bz: 10,
      length: 14.14,
      width: 8,
      lanes: 2,
      oneWay: false,
      from: 'd',
      to: 'c',
      stage: false,
    },
  ],
  outgoing: new Map(),
}

describe('walking route guidance', () => {
  it('finds the shortest pedestrian route and returns minimap points plus compass bearing', () => {
    const routeFrom = createFootRoute(graph, { x: 10, z: 10 })!
    const route = routeFrom({ x: 0, z: 0 })!
    expect(route.distance).toBeCloseTo(20)
    expect(route.points).toEqual([
      { x: 0, z: 0 },
      { x: 10, z: 0 },
      { x: 10, z: 10 },
    ])
    expect(route.bearing).toBeCloseTo(90)
  })

  it('allows pedestrians to walk either way along streets marked one-way', () => {
    const routeFrom = createFootRoute(graph, { x: 0, z: 0 })!
    const route = routeFrom({ x: 10, z: 10 })!
    expect(route).not.toBeNull()
    expect(route!.distance).toBeCloseTo(20)
    expect(route!.points.at(-1)).toEqual({ x: 0, z: 0 })
  })

  it('finds a real CBD street route between landmark-tour checkpoints', () => {
    const zone = loadBakedZone()
    const index = new ZoneIndex(zone)
    const roadGraph = buildRoadGraph(zone, (x, z) => index.buildingAt(x, z))
    const from = CITY_STOP_WORLD[0]
    const destination = CITY_STOP_WORLD[2]
    const routeFrom = createFootRoute(roadGraph, destination)
    expect(routeFrom).not.toBeNull()
    const route = routeFrom!(from)
    expect(route).not.toBeNull()
    expect(route!.points.length).toBeGreaterThan(3)
    expect(route!.distance).toBeGreaterThan(
      Math.hypot(destination.x - from.x, destination.z - from.z),
    )
    expect(route!.distance).toBeLessThan(2_000)
  })

  it('rejects a destination that cannot snap to the street network', () => {
    expect(createFootRoute(graph, { x: 1000, z: 1000 })).toBeNull()
    expect(createFootRoute({ edges: [], outgoing: new Map() }, { x: 0, z: 0 })).toBeNull()
  })
})
