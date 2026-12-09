import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

/** Pre-fractured piece shell: one chunk of the source geometry, re-centred on its own centre. */
export interface Chunk {
  geometry: BufferGeometry;
  /** chunk centre in source geometry space */
  center: Vector3;
  /** bounding radius in source geometry space */
  radius: number;
}

const cache = new Map<BufferGeometry, Chunk[]>();

/**
 * Split a geometry into `count` chunks by grouping triangles around seeds spread with farthest-point
 * sampling (a coarse Voronoi split) plus one Lloyd relaxation. Cached per source geometry.
 * Chunks are open shells: render them DoubleSide so the inside shows.
 */
export function fracture(src: BufferGeometry, count = 12): Chunk[] {
  const hit = cache.get(src);
  if (hit) return hit;
  const geo = src.index ? src.toNonIndexed() : src;
  const pos = geo.getAttribute('position');
  const tris = Math.floor(pos.count / 3);
  const cent = new Float32Array(tris * 3);
  for (let t = 0; t < tris; t++)
    for (let c = 0; c < 3; c++)
      cent[t * 3 + c] = (pos.getComponent(t * 3, c) + pos.getComponent(t * 3 + 1, c) + pos.getComponent(t * 3 + 2, c)) / 3;

  const seeds = relax(cent, tris, farthestSeeds(cent, tris, Math.min(count, tris)));
  const owner = assign(cent, tris, seeds);
  const chunks: Chunk[] = [];
  for (let k = 0; k < seeds.length / 3; k++) {
    const members: number[] = [];
    for (let t = 0; t < tris; t++) if (owner[t] === k) members.push(t);
    if (members.length) chunks.push(buildChunk(geo, members));
  }
  if (geo !== src) geo.dispose();
  cache.set(src, chunks);
  return chunks;
}

export function disposeFractureCache(): void {
  for (const chunks of cache.values()) for (const c of chunks) c.geometry.dispose();
  cache.clear();
}

const dist2 = (a: Float32Array, i: number, b: Float32Array, j: number) =>
  (a[i * 3] - b[j * 3]) ** 2 + (a[i * 3 + 1] - b[j * 3 + 1]) ** 2 + (a[i * 3 + 2] - b[j * 3 + 2]) ** 2;

function farthestSeeds(cent: Float32Array, tris: number, k: number): Float32Array {
  const seeds = new Float32Array(k * 3);
  const minD = new Float32Array(tris).fill(Infinity);
  let pick = Math.floor(Math.random() * tris);
  for (let s = 0; s < k; s++) {
    seeds.set(cent.subarray(pick * 3, pick * 3 + 3), s * 3);
    let best = 0;
    for (let t = 0; t < tris; t++) {
      minD[t] = Math.min(minD[t], dist2(cent, t, seeds, s));
      if (minD[t] > minD[best]) best = t;
    }
    pick = best;
  }
  return seeds;
}

function assign(cent: Float32Array, tris: number, seeds: Float32Array): Uint16Array {
  const owner = new Uint16Array(tris);
  const k = seeds.length / 3;
  for (let t = 0; t < tris; t++) {
    let best = 0;
    let bestD = Infinity;
    for (let s = 0; s < k; s++) {
      const d = dist2(cent, t, seeds, s);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    owner[t] = best;
  }
  return owner;
}

/** One Lloyd step: move each seed to the mean of its triangles. */
function relax(cent: Float32Array, tris: number, seeds: Float32Array): Float32Array {
  const owner = assign(cent, tris, seeds);
  const k = seeds.length / 3;
  const sum = new Float32Array(k * 3);
  const n = new Uint32Array(k);
  for (let t = 0; t < tris; t++) {
    const s = owner[t];
    n[s]++;
    for (let c = 0; c < 3; c++) sum[s * 3 + c] += cent[t * 3 + c];
  }
  for (let s = 0; s < k; s++) if (n[s]) for (let c = 0; c < 3; c++) seeds[s * 3 + c] = sum[s * 3 + c] / n[s];
  return seeds;
}

function buildChunk(geo: BufferGeometry, members: number[]): Chunk {
  const out = new BufferGeometry();
  for (const name of Object.keys(geo.attributes)) {
    const attr = geo.getAttribute(name);
    const size = attr.itemSize;
    const arr = new Float32Array(members.length * 3 * size);
    let w = 0;
    for (const t of members) for (let v = t * 3; v < t * 3 + 3; v++) for (let c = 0; c < size; c++) arr[w++] = attr.getComponent(v, c);
    out.setAttribute(name, new BufferAttribute(arr, size));
  }
  out.computeBoundingBox();
  const center = new Vector3();
  out.boundingBox!.getCenter(center);
  out.translate(-center.x, -center.y, -center.z);
  out.computeBoundingSphere();
  return { geometry: out, center, radius: out.boundingSphere!.radius };
}
