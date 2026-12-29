/** KICC details laid over the mapped buildings: floor bands, crown, helipad, night flag, grounds. */
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { AdditiveBlending, CanvasTexture, DoubleSide, MeshBasicMaterial as ThreeBasic, Quaternion, SRGBColorSpace, Vector3, type MeshBasicMaterial } from 'three'
import { useGame } from '../state/gameStore'
import { runtime } from '../state/runtime'
import { computeSky, createSkyState } from './environment/skyModel'

// Positions in metres, taken from the baked map.
const TOWER: [number, number, number] = [1, 0, 6]
const HALL: [number, number, number] = [-48, 0, 35]
const n = (count: number) => Array.from({ length: count }, (_, i) => i)
const turn = (i: number, count: number) => (i / count) * Math.PI * 2

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  const c = el.getContext('2d')
  if (c) draw(c)
  const texture = new CanvasTexture(el)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** Red over green with a white shield and crossed spears, as the tower is lit on holidays. */
const flagLight = () => {
  const texture = canvas(512, 512, (c) => {
    c.fillStyle = '#d01820'
    c.fillRect(0, 0, 512, 340)
    c.fillStyle = '#10b840'
    c.fillRect(0, 340, 512, 172)
    c.strokeStyle = c.fillStyle = '#ffffff'
    c.lineWidth = 14
    for (const s of [-1, 1]) {
      c.beginPath()
      c.moveTo(256 - s * 170, 440)
      c.lineTo(256 + s * 170, 40)
      c.stroke()
    }
    c.fillStyle = '#b00f18'
    c.beginPath()
    c.ellipse(256, 230, 88, 185, 0, 0, Math.PI * 2)
    c.fill()
    c.stroke()
    c.fillStyle = '#ffffff'
    c.beginPath()
    c.ellipse(256, 230, 18, 160, 0, 0, Math.PI * 2)
    c.fill()
  })
  texture.wrapS = 1000
  texture.repeat.set(2, 1)
  return texture
}

const sign = () =>
  canvas(1024, 256, (c) => {
    c.fillStyle = '#f4efe6'
    c.fillRect(0, 0, 1024, 256)
    c.fillStyle = '#a3141c'
    c.textAlign = 'center'
    c.font = 'bold 170px sans-serif'
    c.fillText('KICC', 512, 160)
    c.font = 'bold 44px sans-serif'
    c.fillText('THE KENYATTA INTERNATIONAL CONVENTION CENTRE', 512, 232, 990)
  })

/** A thin rib from one point to another. */
function Rib({ from, to, thick, colour }: { from: Vector3; to: Vector3; thick: number; colour: string }) {
  const along = to.clone().sub(from)
  const spin = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.clone().normalize())
  return (
    <mesh position={from.clone().add(to).multiplyScalar(0.5)} quaternion={spin}>
      <boxGeometry args={[thick, along.length(), thick]} />
      <meshStandardMaterial color={colour} />
    </mesh>
  )
}

export function Kicc() {
  const shield = useRef<MeshBasicMaterial>(null)
  const windows = useMemo(() => new ThreeBasic({ color: '#ffd48a', transparent: true, opacity: 0 }), [])
  const sky = useMemo(createSkyState, [])
  const textures = useMemo(() => ({ flag: flagLight(), sign: sign() }), [])

  useFrame(() => {
    computeSky(runtime.time, useGame.getState().settings.haze, sky)
    if (shield.current) {
      shield.current.opacity = sky.night * 0.75
      shield.current.visible = sky.night > 0.02
    }
    windows.opacity = sky.night * 0.5
    windows.visible = sky.night > 0.02
  })

  return (
    <group name="kicc-details">
      <group position={TOWER}>
        {/* Terracotta sun ledges, one per floor, over a darker window strip. */}
        {n(27).map((i) => (
          <group key={i} position={[0, 10 + i * 3.1, 0]}>
            <mesh>
              <cylinderGeometry args={[17.8, 17.2, 1.3, 32, 1, true]} />
              <meshStandardMaterial color="#a86f55" flatShading side={DoubleSide} />
            </mesh>
            <mesh position={[0, 1.55, 0]}>
              <cylinderGeometry args={[17, 17, 1.8, 32, 1, true]} />
              <meshStandardMaterial color="#35302e" />
            </mesh>
          </group>
        ))}
        {/* One warm band of window light per floor, after dark. */}
        {n(27).map((i) => (
          <mesh key={i} position={[0, 11.5 + i * 3.1, 0]}>
            <cylinderGeometry args={[17.1, 17.1, 0.9, 32, 1, true]} />
            <primitive object={windows} attach="material" />
          </mesh>
        ))}
        <mesh position={[0, 52, 0]}>
          <cylinderGeometry args={[18, 18, 84, 64, 1, true]} />
          <meshBasicMaterial ref={shield} map={textures.flag} transparent opacity={0} depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
        </mesh>
        {/* Crown, its radial fins and the helipad. */}
        <mesh position={[0, 103, 0]}>
          <cylinderGeometry args={[24, 18, 4, 40]} />
          <meshStandardMaterial color="#5a3a30" flatShading />
        </mesh>
        {n(24).map((i) => (
          <Rib key={i} thick={0.8} colour="#8a5a46"
            from={new Vector3(Math.cos(turn(i, 24)) * 17.5, 100.6, Math.sin(turn(i, 24)) * 17.5)}
            to={new Vector3(Math.cos(turn(i, 24)) * 24.4, 105, Math.sin(turn(i, 24)) * 24.4)} />
        ))}
        <mesh position={[0, 105.4, 0]}>
          <cylinderGeometry args={[13, 13, 0.6, 40]} />
          <meshStandardMaterial color="#8c8a84" />
        </mesh>
        <mesh position={[0, 105.75, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[7, 8, 40]} />
          <meshStandardMaterial color="#e2c230" />
        </mesh>
        {[[-2.5, 0, 1, 8], [2.5, 0, 1, 8], [0, 0, 5, 1]].map(([x = 0, z = 0, w = 1, d = 1], i) => (
          <mesh key={i} position={[x, 105.8, z]}>
            <boxGeometry args={[w, 0.1, d]} />
            <meshStandardMaterial color="#f2d23a" />
          </mesh>
        ))}
      </group>

      {/* Amphitheatre: ribs down the cone and a heavy brim. */}
      <group position={HALL}>
        {n(16).map((i) => (
          <Rib key={i} thick={0.9} colour="#4d3a2e"
            from={new Vector3(Math.cos(turn(i, 16)) * 22.6, 5.2, Math.sin(turn(i, 16)) * 22.6)}
            to={new Vector3(0, 30.4, 0)} />
        ))}
        <mesh position={[0, 5.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[22.6, 0.9, 6, 48]} />
          <meshStandardMaterial color="#5a4436" />
        </mesh>
      </group>

      {/* A row of flags, fountain jets in the mapped pools, the gate and the emblem stone. */}
      {n(18).map((i) => (
        <group key={i} position={[-68 + i * 4, 0, -55]}>
          <mesh position={[0, 6, 0]}>
            <cylinderGeometry args={[0.09, 0.12, 12, 6]} />
            <meshStandardMaterial color="#d8d8d8" />
          </mesh>
          <mesh position={[1.1, 11, 0]}>
            <boxGeometry args={[2.2, 1.4, 0.05]} />
            <meshStandardMaterial color={['#bb0a1e', '#006b3f', '#1d4fa0', '#f2c318', '#111111'][i % 5]} />
          </mesh>
        </group>
      ))}
      {[[-36, -33], [-70, -17], [-60, 4], [-24, -12]].map(([x = 0, z = 0]) =>
        n(5).map((i) => (
          <mesh key={`${x}:${i}`} position={[x - 6 + i * 3, 1.4, z]}>
            <coneGeometry args={[0.25, 2.8, 6]} />
            <meshStandardMaterial color="#e8f6ff" transparent opacity={0.55} />
          </mesh>
        )),
      )}
      <group position={[-30, 0, -70]}>
        {[-8, 8].map((x) => (
          <mesh key={x} position={[x, 3.5, 0]}>
            <boxGeometry args={[1.2, 7, 1.2]} />
            <meshStandardMaterial color="#9c7a68" />
          </mesh>
        ))}
        <mesh position={[0, 8.2, 0]}>
          <boxGeometry args={[18, 2.8, 0.8]} />
          <meshStandardMaterial color="#9c7a68" />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[0, 8.2, side * 0.42]} rotation={[0, side < 0 ? Math.PI : 0, 0]}>
            <planeGeometry args={[11, 2.6]} />
            <meshStandardMaterial map={textures.sign} />
          </mesh>
        ))}
      </group>
      <mesh position={[-10, 1.9, -30]} rotation={[Math.PI / 4, 0, Math.atan(1 / Math.SQRT2)]}>
        <boxGeometry args={[2.2, 2.2, 2.2]} />
        <meshStandardMaterial color="#b9b4ac" />
      </mesh>
    </group>
  )
}
