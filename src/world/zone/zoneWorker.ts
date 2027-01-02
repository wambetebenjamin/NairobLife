/**
 * Zone worker: downloads a baked zone and turns it into meshes off the main thread, so
 * the loading screen keeps animating and (later) new zones can stream in while you play.
 *
 * TODO(streaming): keep the worker alive and load neighbouring zones as the player
 * approaches a zone edge; unload the ones left behind.
 */
import { buildBuildingMesh } from '../geometry/buildings'
import { resolveLandmarkHosts, ridesInWorld } from '../geometry/landmarks'
import { clearedForStadium } from '../talantaStadium'
import { buildGroundMesh } from '../geometry/ground'
import { buildKerbs } from '../geometry/kerbs'
import { buildRaisedRoads } from '../geometry/raisedRoads'
import { buildTreeChunks, scatterTrees } from '../geometry/trees'
import { ZONE_FORMAT_VERSION, type ZoneFile } from './format'
import { groupBuildingsByChunk } from './chunks'
import type { BuildingChunk, LoadRequest, WorkerMessage } from './protocol'

/** A mapped footprint that a hand-built model in World.tsx already stands on. */
function post(message: WorkerMessage, transfer: Transferable[] = []): void {
  self.postMessage(message, { transfer })
}

/** Fetch as text, reporting progress as bytes arrive. */
async function download(url: string, onProgress: (fraction: number) => void): Promise<string> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 45_000)
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) {
      throw new Error(`Could not download the map (${response.status} ${response.statusText})`)
    }
    const reader = response.body?.getReader()
    if (!reader) return await response.text()

    // Content-Length is the compressed size when the server gzips, so it is only a rough
    // guide; fall back to a typical zone size and never report more than "nearly there".
    const expected = Number(response.headers.get('Content-Length')) || 600_000
    const decoder = new TextDecoder()
    let received = 0
    let text = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      text += decoder.decode(value, { stream: true })
      onProgress(Math.min(0.95, received / expected))
    }
    return text + decoder.decode()
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(
        'The Nairobi map download timed out after 45 seconds. Check your connection and try again.',
        { cause: error },
      )
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

async function load(url: string): Promise<void> {
  const text = await download(url, (value) => post({ type: 'progress', stage: 'download', value }))
  const file = JSON.parse(text) as ZoneFile
  if (file.v !== ZONE_FORMAT_VERSION) {
    throw new Error(
      `Zone file is format v${file.v}, this build reads v${ZONE_FORMAT_VERSION}. Run "npm run osm:bake".`,
    )
  }
  post({ type: 'progress', stage: 'download', value: 1 })

  const started = performance.now()
  const transfer: Transferable[] = []

  // KICC is rebuilt as a walkable custom landmark in World.tsx. Keeping its mapped closed prism
  // here would seal the lobby and the roof behind an invisible trimesh collider, so the footprint
  // is dropped before anything is built from it. The chunking rule itself stays in ./chunks, which
  // the glTF export shares: which footprints a *game* chunk should hold is not the same question
  // as how the city is carved up.
  // Talanta Stadium stands on cleared ground: a footprint that overlaps its plot is out of the drawn
  // city, so no mapped tower pokes through the canopy or seals the concourse behind a trimesh.
  const cleared = (building: (typeof file.buildings)[number]) => clearedForStadium(building.p, file.q)
  const groups = [...groupBuildingsByChunk(file).values()]
    .map((group) => ({
      ...group,
      list: group.list.filter((b) => !ridesInWorld(b) && !cleared(b)),
    }))
    .filter((group) => group.list.length > 0)
  const chunks: BuildingChunk[] = []
  // Which footprint carries which hand-built model is a question about the whole zone, not
  // about a chunk: KICC's name, its tower and its wing are three ways that a 400 m chunk
  // boundary is free to split. So it is settled once here and handed to every chunk.
  const hosts = resolveLandmarkHosts(file.buildings, file.q)
  groups.forEach((group, i) => {
    const mesh = buildBuildingMesh(group.list, file.q, hosts)
    chunks.push({ cx: group.cx, cz: group.cz, buildings: group.list.length, mesh })
    transfer.push(
      mesh.positions.buffer,
      mesh.normals.buffer,
      mesh.colors.buffer,
      mesh.uvs.buffer,
      mesh.facades.buffer,
      mesh.indices.buffer,
    )
    post({ type: 'progress', stage: 'buildings', value: (i + 1) / groups.length })
  })

  const ground = buildGroundMesh(file)
  post({ type: 'progress', stage: 'roads', value: 0.7 })
  const raised = buildRaisedRoads(file)
  post({ type: 'progress', stage: 'roads', value: 0.9 })
  // The stones go up after the paint they have to agree with, and before the trees that stand
  // behind them: a trunk in a traffic lane is a kerb in the wrong place.
  const kerbs = buildKerbs(file)
  post({ type: 'progress', stage: 'roads', value: 1 })
  for (const mesh of [ground, raised, kerbs.mesh]) {
    transfer.push(
      mesh.positions.buffer,
      mesh.normals.buffer,
      mesh.colors.buffer,
      mesh.indices.buffer,
    )
  }

  const trees = scatterTrees(file)
  transfer.push(trees.buffer)
  post({ type: 'progress', stage: 'trees', value: 0.4 })
  const treeChunks = buildTreeChunks(trees)
  for (const chunk of treeChunks) {
    for (const mesh of [chunk.wood, chunk.leaves]) {
      transfer.push(
        mesh.positions.buffer,
        mesh.normals.buffer,
        mesh.colors.buffer,
        mesh.sway.buffer,
        mesh.indices.buffer,
      )
    }
  }
  post({ type: 'progress', stage: 'trees', value: 1 })

  post(
    {
      type: 'done',
      file,
      geometry: { chunks, ground, raised, kerbs: kerbs.mesh, kerbRuns: kerbs.runs, trees, treeChunks },
      buildMs: performance.now() - started,
    },
    transfer,
  )
}

self.onmessage = (event: MessageEvent<LoadRequest>) => {
  if (event.data?.type !== 'load') return
  load(event.data.url).catch((error: unknown) => {
    post({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  })
}
