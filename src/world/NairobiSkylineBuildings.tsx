import { useFrame } from '@react-three/fiber'
import { runtime } from '../state/runtime'
import { useStaticColliders } from './physics/useStaticColliders'
import { SKYLINE_MATERIALS, skylineColliders, tower } from './skylineTowers'

/** Stylized Nairobi landmark skyline framing the KICC and cinematic camera paths. */
export function NairobiSkylineBuildings() {
  const materials = SKYLINE_MATERIALS

  // The art is the collider here, since there is no map geometry underneath it to borrow one
  // from: a box per tower, from the ground to the top of its drawn mass.
  useStaticColliders(skylineColliders, [])

  useFrame(() => {
    const night = Math.max(0, Math.min(1, runtime.night))
    materials.times.emissive.set('#38bdf8'); materials.times.emissiveIntensity = night * 0.22
    materials.teleGlass.emissive.set('#fbbf24'); materials.teleGlass.emissiveIntensity = night * 0.22
    materials.britam.emissive.set('#2dd4bf'); materials.britam.emissiveIntensity = night * 0.2
    materials.uap.emissive.set('#60a5fa'); materials.uap.emissiveIntensity = night * 0.2
    materials.windows.emissive.set('#f59e0b'); materials.windows.emissiveIntensity = night * 0.65
    materials.windows.color.set(night > 0.05 ? '#fef08a' : '#27313a')
  })

  return <group name="Nairobi_CBD_And_UpperHill_Skyline">
    {/* Times Tower: octagonal blue shaft, banking podium, stepped crown and mast. */}
    <group position={tower('Times_Tower_Nairobi')} name="Times_Tower_Nairobi">
      <mesh position={[0, 6, 0]} castShadow receiveShadow material={materials.stone}><boxGeometry args={[34, 12, 34]} /></mesh>
      <mesh position={[0, 70, 0]} castShadow receiveShadow material={materials.times}><cylinderGeometry args={[13.5, 14.5, 124, 8]} /></mesh>
      {[0, 1, 2, 3].map((i) => { const a = i * Math.PI / 2 + Math.PI / 4; return <mesh key={i} position={[Math.cos(a) * 13.8, 70, Math.sin(a) * 13.8]} rotation-y={-a} material={materials.stone}><boxGeometry args={[2.3, 126, 2.3]} /></mesh> })}
      {Array.from({ length: 20 }, (_, i) => <mesh key={i} position={[0, 14 + i * 5.8, 0]} material={materials.stone}><cylinderGeometry args={[14.1, 14.1, 0.28, 8]} /></mesh>)}
      <mesh position={[0, 134, 0]} material={materials.stone}><cylinderGeometry args={[8.5, 11, 6, 8]} /></mesh>
      <mesh position={[0, 145, 0]} material={materials.steel}><cylinderGeometry args={[0.18, 0.55, 18, 8]} /></mesh>
    </group>

    {/* Teleposta: chamfered stone-and-glass core with strong vertical ribs and masts. */}
    <group position={tower('Teleposta_Towers_Nairobi')} name="Teleposta_Towers_Nairobi">
      <mesh position={[0, 10, 0]} material={materials.stone}><boxGeometry args={[32, 20, 26]} /></mesh>
      <mesh position={[0, 62, 0]} material={materials.teleGlass}><cylinderGeometry args={[12.5, 15, 102, 6]} /></mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => { const a = i * Math.PI / 3; return <mesh key={i} position={[Math.cos(a) * 13.6, 62, Math.sin(a) * 13.6]} rotation-y={-a} material={materials.stone}><boxGeometry args={[2.1, 104, 2.1]} /></mesh> })}
      {[-3, 3].map((x) => <mesh key={x} position={[x, 122, 0]} material={materials.steel}><cylinderGeometry args={[0.14, 0.35, x < 0 ? 16 : 12, 8]} /></mesh>)}
    </group>

    {/* Britam: tapering four-sided teal prism framed by a rising diagonal diagrid. */}
    <group position={tower('Britam_Tower_UpperHill')} name="Britam_Tower_UpperHill">
      <mesh position={[0, 9, 0]} material={materials.cbd}><boxGeometry args={[38, 18, 34]} /></mesh>
      <mesh position={[0, 96, 0]} rotation-y={Math.PI / 4} castShadow receiveShadow material={materials.britam}><cylinderGeometry args={[6.5, 16.5, 168, 4]} /></mesh>
      {Array.from({ length: 18 }, (_, i) => { const y = 20 + i * 9.4; const radius = 16.2 - i * 0.55; return <mesh key={i} position={[0, y, 0]} rotation-y={Math.PI / 4 + i * 0.055} material={materials.steel}><cylinderGeometry args={[radius, radius + 0.35, 0.58, 4]} /></mesh> })}
      <mesh position={[0, 198, 0]} material={materials.steel}><cylinderGeometry args={[0.15, 0.9, 36, 8]} /></mesh>
    </group>

    {/* UAP Old Mutual: sapphire glass slab, floor bands and crown mast. */}
    <group position={tower('UAP_Old_Mutual_Tower')} name="UAP_Old_Mutual_Tower">
      <mesh position={[0, 78, 0]} castShadow receiveShadow material={materials.uap}><boxGeometry args={[24, 156, 20]} /></mesh>
      {Array.from({ length: 24 }, (_, i) => <mesh key={i} position={[0, 12 + i * 6, 0]} material={materials.steel}><boxGeometry args={[24.6, 0.42, 20.6]} /></mesh>)}
      <mesh position={[0, 165, 0]} material={materials.steel}><cylinderGeometry args={[0.16, 0.45, 18, 8]} /></mesh>
    </group>

    {/* CBD neighbors: warm office bands illuminate with the existing day/night cycle. */}
    <group position={tower('NSSF_Building_Nairobi')} name="NSSF_Building_Nairobi">
      <mesh position={[0, 48, 0]} castShadow receiveShadow material={materials.cbd}><boxGeometry args={[26, 96, 22]} /></mesh>
      {Array.from({ length: 16 }, (_, i) => <mesh key={i} position={[0, 8 + i * 5.4, 0]} material={materials.windows}><boxGeometry args={[26.4, 1.8, 22.4]} /></mesh>)}
    </group>
    <group position={tower('Nyayo_House_Nairobi')} name="Nyayo_House_Nairobi">
      <mesh position={[0, 42, 0]} castShadow receiveShadow material={materials.cbd}><boxGeometry args={[24, 84, 20]} /></mesh>
      {Array.from({ length: 14 }, (_, i) => <mesh key={i} position={[0, 7 + i * 5.2, 0]} material={materials.windows}><boxGeometry args={[24.4, 1.7, 20.4]} /></mesh>)}
    </group>
  </group>
}
