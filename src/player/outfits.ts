/** Clothes for the main character. Each entry recolours parts of hero.glb; `bare` parts show skin. */
import { Mesh, type MeshStandardMaterial, type Object3D } from 'three'

const SKIN = '#6e4939'

interface Outfit {
  name: string
  colours: Record<string, string>
  bare?: string[]
  hide?: string[]
}

export const OUTFITS: Outfit[] = [
  { name: 'Office', colours: { shirt: '#697a93', trouser: '#1e1e1e', shoe: '#181616' }, hide: ['tie'] },
  { name: 'Suit', colours: { shirt: '#17213a', trouser: '#17213a', shoe: '#0d0c0c', tie: '#96141e' }, hide: ['button'] },
  { name: 'Harambee', colours: { shirt: '#bb0a1e', trouser: '#10151c', shoe: '#eeeeee' }, bare: ['sleeve'], hide: ['tie', 'button', 'metal'] },
  { name: 'Weekend', colours: { shirt: '#f2efe6', trouser: '#2f4d73', shoe: '#7a5232' }, bare: ['sleeve'], hide: ['tie', 'metal'] },
  { name: 'Safari', colours: { shirt: '#b59a6a', trouser: '#8a7449', shoe: '#5a3d24' }, bare: ['sleeve', 'shin'], hide: ['tie'] },
  { name: 'Sports', colours: { shirt: '#006b3f', trouser: '#111111', shoe: '#f2c318' }, bare: ['sleeve', 'shin'], hide: ['tie', 'button', 'metal', 'belt'] },
]

export function wear(root: Object3D, outfit: Outfit): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    const material = node.material as MeshStandardMaterial
    const part = material.name
    if (part === 'face') return
    // Sleeves and lower legs follow the shirt and trousers unless the outfit leaves them bare.
    const like = part === 'sleeve' ? 'shirt' : part === 'shin' ? 'trouser' : part
    const colour = outfit.bare?.includes(part) ? SKIN : outfit.colours[like]
    if (colour) material.color.set(colour)
    node.visible = !outfit.hide?.includes(part)
  })
}
