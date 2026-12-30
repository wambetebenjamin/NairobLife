import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { createNairobiPBRTextures } from './nairobiPBRTextures'

type V3 = [number, number, number]

interface NairobiGTAStreetProps {
  length?: number
  width?: number
  nightMode?: boolean
  position?: V3
}

/**
 * Reusable Nairobi boulevard segment inspired by the supplied design.
 * Use only where a purpose-built street is wanted; the CBD's real OSM road decals are
 * still rendered by Ground and must not be overlaid with this fixed test boulevard.
 */
export function NairobiGTAStreet({
  length = 380,
  width = 24,
  nightMode = false,
  position = [0, 0, 82],
}: NairobiGTAStreetProps) {
  const pbr = useMemo(() => createNairobiPBRTextures(), [])
  const { asphaltMap, roughnessMap, cabroMap } = pbr
  useEffect(() => {
    asphaltMap.repeat.set(1, length / 24)
    roughnessMap.repeat.set(1, length / 24)
    cabroMap.repeat.set(4, length / 6)
  }, [asphaltMap, roughnessMap, cabroMap, length])
  useEffect(() => () => pbr.dispose(), [pbr])

  const mats = useMemo(() => ({
    road: new THREE.MeshStandardMaterial({ map: asphaltMap, roughnessMap, bumpMap: roughnessMap, bumpScale: 0.04, roughness: nightMode ? 0.42 : 0.85, metalness: nightMode ? 0.25 : 0.05 }),
    cabro: new THREE.MeshStandardMaterial({ map: cabroMap, bumpMap: cabroMap, bumpScale: 0.025, roughness: 0.9 }),
    curb: [new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.7 }), new THREE.MeshStandardMaterial({ color: '#18181b', roughness: 0.7 })],
    zebra: new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.65 }),
    concrete: new THREE.MeshStandardMaterial({ color: '#a8a29e', roughness: 0.85 }),
    steel: new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.3, metalness: 0.85 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: nightMode ? 3.5 : 0.3 }),
  }), [asphaltMap, roughnessMap, cabroMap, nightMode])
  useEffect(() => () => {
    mats.road.dispose(); mats.cabro.dispose(); mats.curb.forEach((material) => material.dispose())
    mats.zebra.dispose(); mats.concrete.dispose(); mats.steel.dispose(); mats.lamp.dispose()
  }, [mats])

  const curbs = useMemo(() => Array.from({ length: Math.floor(length / 4) }, (_, i) => -length / 2 + i * 4 + 2), [length])
  const piers = useMemo(() => Array.from({ length: Math.floor(length / 28) }, (_, i) => -length / 2 + 14 + i * 28), [length])

  return (
    <group position={position} name="Nairobi_GTA_Street_And_Expressway">
      <mesh position={[0, 0.03, 0]} rotation={[0, Math.PI / 2, 0]} receiveShadow material={mats.road}><boxGeometry args={[width, 0.08, length]} /></mesh>
      {[-1, 1].map((side) => <mesh key={side} position={[0, 0.14, side * (width / 2 + 4)]} rotation={[0, Math.PI / 2, 0]} receiveShadow material={mats.cabro}><boxGeometry args={[8, 0.24, length]} /></mesh>)}
      {curbs.map((x, index) => <group key={x}>
        {[-1, 1].map((side) => <mesh key={side} position={[x, 0.15, side * width / 2]} receiveShadow material={mats.curb[index % 2]}><boxGeometry args={[3.95, 0.26, 0.32]} /></mesh>)}
      </group>)}
      {[-65, 65].map((x) => <group key={x} position={[x, 0.075, 0]}>{Array.from({ length: 9 }, (_, stripe) => <mesh key={stripe} position={[0, 0, -9.5 + stripe * 2.35]} material={mats.zebra}><boxGeometry args={[3.8, 0.015, 1.15]} /></mesh>)}</group>)}
      <group position={[0, 9.5, 0]}>
        <mesh rotation={[0, Math.PI / 2, 0]} castShadow receiveShadow material={mats.road}><boxGeometry args={[16.5, 0.65, length]} /></mesh>
        {[-8, 8].map((z) => <mesh key={z} position={[0, 0.75, z]} material={mats.concrete}><boxGeometry args={[length, 0.9, 0.45]} /></mesh>)}
      </group>
      {piers.map((x, index) => <group key={x} position={[x, 0, 0]}>
        <mesh position={[0, 4.3, 0]} castShadow material={mats.concrete}><boxGeometry args={[2.2, 8.6, 3.6]} /></mesh>
        <group position={[0, 9.8, 0]}>
          <mesh position={[0, 3.6, 0]} material={mats.steel}><cylinderGeometry args={[0.1, 0.16, 7.2, 10]} /></mesh>
          {[-1, 1].map((side) => <mesh key={side} position={[0, 7.1, side * 1.6]} rotation={[side * 0.22, 0, 0]} material={mats.steel}><boxGeometry args={[0.1, 0.1, 3.2]} /></mesh>)}
          {[-1, 1].map((side) => <mesh key={side} position={[0, 7.35, side * 3]} material={mats.lamp}><boxGeometry args={[0.35, 0.12, 0.7]} /></mesh>)}
          {nightMode && index % 2 === 0 && <pointLight position={[0, 6.8, 0]} color="#fbbf24" intensity={18} distance={36} />}
        </group>
      </group>)}
    </group>
  )
}

export default NairobiGTAStreet
