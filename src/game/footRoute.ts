import type { RoadGraph } from '../vehicles/traffic/graph'

export interface FootRoute {
  points: { x: number; z: number }[]
  distance: number
  bearing: number
}

interface Node {
  x: number
  z: number
}
interface Link {
  to: string
  length: number
}

/**
 * Builds a route tree rooted at one destination. Pedestrians may use either side of a
 * one-way street, so the mapped ground-road graph is treated as undirected here.
 */
export function createFootRoute(
  graph: RoadGraph,
  target: Node,
): ((from: Node) => FootRoute | null) | null {
  const nodes = new Map<string, Node>()
  const links = new Map<string, Link[]>()
  const addNode = (id: string, node: Node) => {
    nodes.set(id, node)
    if (!links.has(id)) links.set(id, [])
  }
  for (const edge of graph.edges) {
    addNode(edge.from, { x: edge.ax, z: edge.az })
    addNode(edge.to, { x: edge.bx, z: edge.bz })
    links.get(edge.from)!.push({ to: edge.to, length: edge.length })
    links.get(edge.to)!.push({ to: edge.from, length: edge.length })
  }
  if (!nodes.size) return null

  const nearest = (point: Node) => {
    let id: string | undefined
    let distanceSq = Infinity
    for (const [candidate, node] of nodes) {
      const dx = node.x - point.x
      const dz = node.z - point.z
      const d = dx * dx + dz * dz
      if (d < distanceSq) {
        id = candidate
        distanceSq = d
      }
    }
    return id ? { id, distance: Math.sqrt(distanceSq) } : null
  }
  const goal = nearest(target)
  if (!goal || goal.distance > 60) return null

  // Heap-based Dijkstra rooted at the snapped destination, storing each node's next hop.
  const distances = new Map<string, number>([[goal.id, 0]])
  const nextHop = new Map<string, string>()
  const heap: { id: string; distance: number }[] = [{ id: goal.id, distance: 0 }]
  const push = (item: { id: string; distance: number }) => {
    heap.push(item)
    let index = heap.length - 1
    while (index > 0) {
      const parent = (index - 1) >> 1
      if (heap[parent].distance <= item.distance) break
      heap[index] = heap[parent]
      index = parent
    }
    heap[index] = item
  }
  const pop = () => {
    const first = heap[0]
    const last = heap.pop()!
    if (heap.length) {
      let index = 0
      while (true) {
        let child = index * 2 + 1
        if (child >= heap.length) break
        if (child + 1 < heap.length && heap[child + 1].distance < heap[child].distance) child++
        if (heap[child].distance >= last.distance) break
        heap[index] = heap[child]
        index = child
      }
      heap[index] = last
    }
    return first
  }
  while (heap.length) {
    const current = pop()!
    if (current.distance !== distances.get(current.id)) continue
    for (const link of links.get(current.id) ?? []) {
      const distance = current.distance + link.length
      if (distance < (distances.get(link.to) ?? Infinity)) {
        distances.set(link.to, distance)
        nextHop.set(link.to, current.id)
        push({ id: link.to, distance })
      }
    }
  }

  return (from) => {
    const start = nearest(from)
    if (!start || !distances.has(start.id)) return null
    const routePoints: Node[] = [from]
    const startNode = nodes.get(start.id)!
    if (start.distance > 1) routePoints.push(startNode)
    let id = start.id
    const seen = new Set<string>()
    while (id !== goal.id) {
      if (seen.has(id)) return null
      seen.add(id)
      const next = nextHop.get(id)
      if (!next) return null
      id = next
      routePoints.push(nodes.get(id)!)
    }
    const goalNode = nodes.get(goal.id)!
    if (Math.hypot(target.x - goalNode.x, target.z - goalNode.z) > 1) routePoints.push(target)

    // Aim at the snapped node when off-network, otherwise point along the next road segment.
    let headingTarget = routePoints[1] ?? target
    if (start.distance <= 4) headingTarget = routePoints[1] ?? target
    const dx = headingTarget.x - from.x
    const dz = headingTarget.z - from.z
    return {
      points: routePoints,
      distance: start.distance + (distances.get(start.id) ?? 0) + goal.distance,
      bearing: ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360,
    }
  }
}
