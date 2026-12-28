import { useGLTF } from '@react-three/drei'
import { useMemo } from 'react'
import { Box3, Vector3 } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import type { ZoneArea } from './zone/format'

type ParkProp = { name: string; path: string; x: number; z: number; yaw: number; height: number }

/** Recognizable loose props from the supplied models, staged inside Nairobi's mapped green space. */
export function ParkAssets({ areas, q }: { areas: ZoneArea[]; q: number }) {
  const { scene: bicycleA } = useGLTF('/assets/drive/imported/prop_bicycle_a.glb')
  const { scene: bicycleB } = useGLTF('/assets/drive/imported/prop_bicycle_b.glb')
  const { scene: elephant } = useGLTF('/assets/drive/imported/landmark_elephant_sculpture.glb')
  const { scene: seat } = useGLTF('/assets/drive/imported/prop_park_seat.glb')
  const { scene: grass } = useGLTF('/assets/drive/imported/prop_ornamental_grass.glb')
  const park = useMemo(() => areas
    .filter((area) => ['park', 'garden', 'plaza'].includes(area.k) && area.p.length >= 6)
    .sort((a, b) => Math.abs(polygonArea(b.p)) - Math.abs(polygonArea(a.p)))[0], [areas])
  const props = useMemo<ParkProp[]>(() => {
    if (!park) return []
    const [centroidX, centroidZ] = polygonCentroid(park.p)
    const x = centroidX / q
    const z = centroidZ / q
    return [
      { name: 'bicycle-a', path: 'a', x: x - 3, z: z + 4, yaw: 0.2, height: 1.15 },
      { name: 'bicycle-b', path: 'b', x: x + 3, z: z + 4, yaw: -0.35, height: 1.15 },
      { name: 'elephant-sculpture', path: 'elephant', x: x - 6, z: z - 2, yaw: 0.4, height: 2.3 },
      { name: 'park-seat', path: 'seat', x: x + 6, z: z - 3, yaw: Math.PI, height: 0.85 },
      { name: 'ornamental-grass', path: 'grass', x: x + 8, z: z + 2, yaw: 0.8, height: 1.4 },
      { name: 'ornamental-grass-2', path: 'grass', x: x - 8, z: z + 3, yaw: -0.5, height: 1.4 },
    ]
  }, [park, q])
  const assets = [bicycleA, bicycleB, elephant, seat, grass]
  return <group name="drive-identified-park-assets">{props.map((prop) => <ParkModel key={prop.name} prop={prop} source={assets[prop.path === 'a' ? 0 : prop.path === 'b' ? 1 : prop.path === 'elephant' ? 2 : prop.path === 'seat' ? 3 : 4]} />)}</group>
}

function ParkModel({ prop, source }: { prop: ParkProp; source: import('three').Group }) {
  const model = useMemo(() => {
    const object = clone(source)
    object.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(object)
    const size = bounds.getSize(new Vector3())
    const center = bounds.getCenter(new Vector3())
    const scale = prop.height / Math.max(size.y, 0.01)
    object.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale)
    object.scale.setScalar(scale)
    object.traverse((node) => { if ('isMesh' in node && node.isMesh) { node.castShadow = true; node.receiveShadow = true } })
    return object
  }, [source, prop.height])
  return <group name={`drive-${prop.name}`} position={[prop.x, 0, prop.z]} rotation={[0, prop.yaw, 0]}><primitive object={model} /></group>
}

function polygonArea(points: number[]) {
  let area = 0
  const count = points.length / 2
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count
    area += points[i * 2] * points[j * 2 + 1] - points[j * 2] * points[i * 2 + 1]
  }
  return area / 2
}

function polygonCentroid(points: number[]): [number, number] {
  let twiceArea = 0, x = 0, z = 0
  const count = points.length / 2
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count
    const cross = points[i * 2] * points[j * 2 + 1] - points[j * 2] * points[i * 2 + 1]
    twiceArea += cross
    x += (points[i * 2] + points[j * 2]) * cross
    z += (points[i * 2 + 1] + points[j * 2 + 1]) * cross
  }
  if (Math.abs(twiceArea) < 1e-6) return [0, 0]
  return [x / (3 * twiceArea), z / (3 * twiceArea)]
}
