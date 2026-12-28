/** Mapped signs and simple two-axis signal lights. */
import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { Box3, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Shape, ShapeGeometry, Vector3 } from 'three'
import { runtime } from '../../state/runtime'
import { greenAxis } from '../../core/trafficSignals'
import { CanvasTexture, MeshBasicMaterial, SRGBColorSpace } from 'three'
import type { LoadedZone } from '../zone/loadZone'

export function StreetFurniture({ zone }: { zone: LoadedZone }) {
  const signBundle = useGLTF('/assets/drive/imported/road_signs_pack.glb')
  const roadPack = useGLTF('/assets/drive/imported/road_modular_city_pack.glb')
  const stopSign = useMemo(() => {
    signBundle.scene.updateMatrixWorld(true)
    // Some export pipelines flatten/remove the named parent while keeping its sign mesh.
    // Search the imported hierarchy by label before falling back to a procedural stop sign,
    // so a packaging/name mismatch can never crash the whole world render.
    let source = signBundle.scene.getObjectByName('Stop Sign Parent') ?? signBundle.scene.getObjectByName('Stop Sign')
    if (!source) {
      signBundle.scene.traverse((node) => {
        if (!source && /stop\s*sign/i.test(node.name)) source = node
      })
    }
    if (!source) return createFallbackStopSign()
    const object = clone(source)
    object.matrix.copy(source.matrixWorld)
    object.matrixAutoUpdate = false
    object.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(object)
    const size = bounds.getSize(new Vector3())
    const center = bounds.getCenter(new Vector3())
    const scale = 2.4 / Math.max(size.y, 0.01)
    const fitted = new Group()
    fitted.add(object)
    fitted.scale.setScalar(scale)
    fitted.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale)
    fitted.traverse((node) => {
      if ('isMesh' in node && node.isMesh) {
        node.castShadow = true
        node.receiveShadow = true
      }
    })
    return fitted
  }, [signBundle.scene])
  const crossingTile = useMemo(() => {
    roadPack.scene.updateMatrixWorld(true)
    const source = roadPack.scene.getObjectByName('Object_17')
    if (!source) throw new Error('Drive road pack is missing its crossing tile')
    const object = clone(source)
    object.matrix.copy(source.matrixWorld)
    object.matrixAutoUpdate = false
    object.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(object)
    const size = bounds.getSize(new Vector3())
    const center = bounds.getCenter(new Vector3())
    const fitted = new Group()
    fitted.add(object)
    fitted.position.set(-center.x, -bounds.min.y, -center.z)
    fitted.traverse((node) => {
      if ('isMesh' in node && node.isMesh) node.receiveShadow = true
    })
    return { object: fitted, width: size.x, length: size.z }
  }, [roadPack.scene])
  const crossingTiles = useMemo(() => {
    const q = zone.file.q
    return zone.file.pois.filter((poi) => poi.k === 'crossing').map((poi, id) => {
      let best = { distance: Infinity, dx: 0, dz: 1, width: 7 }
      for (const road of zone.file.roads) {
        for (let i = 0; i + 3 < road.p.length; i += 2) {
          const ax = road.p[i] / q, az = road.p[i + 1] / q
          const bx = road.p[i + 2] / q, bz = road.p[i + 3] / q
          const dx = bx - ax, dz = bz - az, lenSq = dx * dx + dz * dz
          if (lenSq < 0.01) continue
          const t = Math.max(0, Math.min(1, ((poi.x / q - ax) * dx + (poi.z / q - az) * dz) / lenSq))
          const distance = Math.hypot(poi.x / q - (ax + dx * t), poi.z / q - (az + dz * t))
          if (distance < best.distance) best = { distance, dx, dz, width: road.w }
        }
      }
      return {
        id,
        x: poi.x / q,
        z: poi.z / q,
        yaw: Math.atan2(best.dx, best.dz),
        width: best.width,
      }
    })
  }, [zone])
  const crossingSigns = useMemo(() => {
    const q = zone.file.q
    return zone.file.pois.filter((poi) => poi.k === 'crossing').map((poi, id) => {
      let best = { distance: Infinity, dx: 0, dz: 1 }
      for (const road of zone.file.roads) {
        for (let i = 0; i + 3 < road.p.length; i += 2) {
          const ax = road.p[i] / q, az = road.p[i + 1] / q
          const bx = road.p[i + 2] / q, bz = road.p[i + 3] / q
          const dx = bx - ax, dz = bz - az, lenSq = dx * dx + dz * dz
          if (lenSq < 0.01) continue
          const t = Math.max(0, Math.min(1, ((poi.x / q - ax) * dx + (poi.z / q - az) * dz) / lenSq))
          const distance = Math.hypot(poi.x / q - (ax + dx * t), poi.z / q - (az + dz * t))
          if (distance < best.distance) best = { distance, dx, dz }
        }
      }
      const length = Math.max(0.01, Math.hypot(best.dx, best.dz))
      const side = id % 2 ? 1 : -1
      return {
        id,
        x: poi.x / q + (-best.dz / length) * side * 2.6,
        z: poi.z / q + (best.dx / length) * side * 2.6,
        yaw: Math.atan2(best.dx, best.dz),
      }
    })
  }, [zone])
  const entries = useMemo(
    () =>
      zone.file.pois
        .filter((p) => p.k === 'stage' || p.k === 'lamp' || p.k === 'signal')
        .map((p, i) => ({ ...p, x: p.x / zone.file.q, z: p.z / zone.file.q, id: i })),
    [zone],
  )
  const texture = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 256
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#116d46'
    ctx.fillRect(0, 0, 512, 256)
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.font = 'bold 68px sans-serif'
    ctx.fillText('MATATU', 256, 104)
    ctx.font = 'bold 68px sans-serif'
    ctx.fillText('STAGE', 256, 190)
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    return t
  }, [])
  const sign = useMemo(() => new MeshBasicMaterial({ map: texture }), [texture])
  const lights = useMemo(
    () => ({
      xr: new MeshBasicMaterial(),
      xg: new MeshBasicMaterial(),
      zr: new MeshBasicMaterial(),
      zg: new MeshBasicMaterial(),
    }),
    [],
  )
  useFrame(() => {
    const axis = greenAxis(runtime.trafficTime)
    lights.xr.color.set(axis === 'x' ? '#3d1010' : '#ff3333')
    lights.xg.color.set(axis === 'x' ? '#38d979' : '#103324')
    lights.zr.color.set(axis === 'z' ? '#3d1010' : '#ff3333')
    lights.zg.color.set(axis === 'z' ? '#38d979' : '#103324')
  })
  useEffect(() => () => Object.values(lights).forEach((light) => light.dispose()), [lights])
  useEffect(
    () => () => {
      texture.dispose()
      sign.dispose()
    },
    [texture, sign],
  )
  return (
    <group name="street-furniture">
      {crossingTiles.map((p) => (
        <group key={`drive-crossing-${p.id}`} position={[p.x, 0.025, p.z]} rotation={[0, p.yaw, 0]} scale={[p.width / Math.max(crossingTile.width, 0.01), 1, 3 / Math.max(crossingTile.length, 0.01)]}>
          <primitive object={clone(crossingTile.object)} />
        </group>
      ))}
      {crossingSigns.map((p) => (
        <group key={`drive-stop-${p.id}`} position={[p.x, 0, p.z]} rotation={[0, p.yaw, 0]}>
          <primitive object={clone(stopSign)} />
        </group>
      ))}
      {entries.map((p) => (
        <group key={p.id} position={[p.x, 0, p.z]}>
          <mesh position={[0, 1.65, 0]}>
            <boxGeometry args={[0.12, 3.3, 0.12]} />
            <meshLambertMaterial color="#55595b" />
          </mesh>
          {p.k === 'stage' && (
            <mesh position={[0, 3.05, 0]} material={sign}>
              <planeGeometry args={[1.6, 0.8]} />
            </mesh>
          )}
          {p.k === 'signal' && (
            <>
              <mesh position={[0, 3.2, 0]}>
                <boxGeometry args={[0.35, 0.95, 0.28]} />
                <meshLambertMaterial color="#252525" />
              </mesh>
              <mesh position={[0, 3.45, 0.15]} material={lights.zr}>
                <sphereGeometry args={[0.1, 6, 4]} />
              </mesh>
              <mesh position={[0, 2.93, 0.15]} material={lights.zg}>
                <sphereGeometry args={[0.1, 6, 4]} />
              </mesh>
              <mesh position={[0.18, 3.45, 0]} material={lights.xr}>
                <sphereGeometry args={[0.1, 6, 4]} />
              </mesh>
              <mesh position={[0.18, 2.93, 0]} material={lights.xg}>
                <sphereGeometry args={[0.1, 6, 4]} />
              </mesh>
            </>
          )}
          {p.k === 'lamp' && (
            <mesh position={[0, 3.35, 0]}>
              <boxGeometry args={[0.48, 0.16, 0.3]} />
              <meshBasicMaterial color="#ffe7ae" />
            </mesh>
          )}
        </group>
      ))}
    </group>
  )
}

/** A self-contained roadside STOP sign for model exports that lack the named sign node. */
function createFallbackStopSign() {
  const group = new Group()
  group.name = 'procedural-stop-sign-fallback'
  const octagon = (radius: number) => {
    const shape = new Shape()
    for (let i = 0; i < 8; i++) {
      const angle = Math.PI / 8 + (i * Math.PI) / 4
      const x = Math.cos(angle) * radius
      const y = Math.sin(angle) * radius
      if (i === 0) shape.moveTo(x, y)
      else shape.lineTo(x, y)
    }
    shape.closePath()
    return new ShapeGeometry(shape)
  }
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const context = canvas.getContext('2d')!
  context.fillStyle = '#c82026'
  context.fillRect(0, 0, 256, 256)
  context.fillStyle = '#ffffff'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = 'bold 54px sans-serif'
  context.fillText('STOP', 128, 132)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  const post = new Mesh(new CylinderGeometry(0.045, 0.055, 2.2, 8), new MeshStandardMaterial({ color: '#777777', roughness: 0.72 }))
  post.position.y = 1.1
  post.castShadow = true
  const rim = new Mesh(octagon(0.57), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, side: 2 }))
  rim.position.set(0, 2.05, 0)
  rim.castShadow = true
  const face = new Mesh(octagon(0.49), new MeshStandardMaterial({ map: texture, roughness: 0.5, side: 2 }))
  face.position.set(0, 2.05, 0.012)
  face.castShadow = true
  group.add(post, rim, face)
  return group
}
