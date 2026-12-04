// Traces the 911 from the side for the Stelvio painting, so the little car there is the real car's outline and not a
// drawing of it. Rasterises public/models/911.glb as seen square from its right, keeps the nearest surface at every
// point, and writes the outline of each material as an SVG path, the paint split into a few tones by which way it
// faces. It also fits the roof rack the way src/garage/rack.ts does, so the bike stands where it does in the garage.
//
//   node scripts/models/trace-911.ts
//
// Writes src/stelvio/side911.ts.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Matrix3, Vector3, type BufferGeometry, type Mesh } from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODEL = join(root, 'public', 'models', '911.glb');
const OUT = join(root, 'src', 'stelvio', 'side911.ts');

// The model is in metres, wheels on y = 0, nose towards +z, +x the driver's side. Seen from its right (from -x), the
// nose is to the right: across the picture is z, up is y, and nearer is smaller x.
// A pixel is a little under what the painting can show of the car when it zooms in on it.
const PIXEL = 0.006;
const FROM = { z: -2.36, y: -0.02 };
const WIDTH = Math.ceil(4.72 / PIXEL);
const HEIGHT = Math.ceil(1.36 / PIXEL);

// What each material is drawn as. Paint and wheels get tones as well, from which way they face.
const PART: Record<string, string> = {
  paint: 'paint',
  trim: 'trim',
  gloss_black: 'trim',
  interior: 'trim',
  chrome: 'chrome',
  glass: 'glass',
  glass_privacy: 'glass',
  glass_roof: 'glass',
  lamp_housing: 'headlight',
  lens: 'headlight',
  light_white: 'headlight',
  light_red: 'red',
  light_red_lit: 'red',
  tyre: 'tyre',
  wheel: 'wheel',
  brake_disc: 'disc',
  caliper: 'caliper',
};

// From src/garage/rack.ts.
const BOARD_Z = -0.6;
const BOARD_CLEARANCE = 0.052;
const BOARD_THICKNESS = 0.012;
const AXLE_HEIGHT = 0.052;
const CRADLE_HEIGHT = 0.064;
// From src/garage/bike.ts: the Backroad's wheel radius and wheelbase.
const WHEEL_RADIUS = 0.351;
const WHEELBASE = 1.026;

interface Triangle {
  part: string;
  a: Vector3;
  b: Vector3;
  c: Vector3;
  na: Vector3;
  nb: Vector3;
  nc: Vector3;
}

async function load(): Promise<Triangle[]> {
  const data = await readFile(MODEL);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '');
  gltf.scene.updateMatrixWorld(true);
  const triangles: Triangle[] = [];
  gltf.scene.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const part = PART[(mesh.material as { name: string }).name];
    if (!part) throw new Error(`No part for the material ${(mesh.material as { name: string }).name}`);
    const geometry = mesh.geometry as BufferGeometry;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const turn = new Matrix3().getNormalMatrix(mesh.matrixWorld);
    const vertex = (i: number) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    const facing = (i: number) => new Vector3().fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
    const index = geometry.index;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 3) {
      const [ia, ib, ic] = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k)) as [number, number, number];
      triangles.push({ part, a: vertex(ia), b: vertex(ib), c: vertex(ic), na: facing(ia), nb: facing(ib), nc: facing(ic) });
    }
  });
  return triangles;
}

// ---------- the side view ----------

function rasterise(triangles: Triangle[]) {
  const depth = new Float32Array(WIDTH * HEIGHT).fill(Infinity);
  const part = new Array<string>(WIDTH * HEIGHT).fill('');
  const normal = new Float32Array(WIDTH * HEIGHT * 3);
  const u = (p: Vector3) => (p.z - FROM.z) / PIXEL;
  const v = (p: Vector3) => (p.y - FROM.y) / PIXEL;
  for (const t of triangles) {
    const [ax, ay, bx, by, cx, cy] = [u(t.a), v(t.a), u(t.b), v(t.b), u(t.c), v(t.c)];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(HEIGHT - 1, Math.ceil(Math.max(ay, by, cy))); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(WIDTH - 1, Math.ceil(Math.max(ax, bx, cx))); x++) {
        const [px, py] = [x + 0.5, y + 0.5];
        const wa = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / area;
        const wb = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / area;
        const wc = 1 - wa - wb;
        if (wa < 0 || wb < 0 || wc < 0) continue;
        const at = y * WIDTH + x;
        const d = wa * t.a.x + wb * t.b.x + wc * t.c.x;
        if (d >= depth[at]!) continue;
        depth[at] = d;
        part[at] = t.part;
        const n = new Vector3().addScaledVector(t.na, wa).addScaledVector(t.nb, wb).addScaledVector(t.nc, wc).normalize();
        // Whichever way the triangle was wound, the side of it that's seen faces the viewer, towards -x.
        if (n.x > 0) n.negate();
        normal.set([n.x, n.y, n.z], at * 3);
      }
    }
  }
  return { part, normal };
}

// How bright a surface is drawn, from 0 to 1: up to the sky is light, down to the ground dark, with the painting's
// light from the top left (from above, behind the car and in front of it) on top of that. A flank square to the
// viewer comes out at about 0.67, one tilted 30° up at 0.95, and one tilted 30° down at 0.34.
function brightness(n: Vector3) {
  const light = new Vector3(-0.55, 0.75, -0.35).normalize();
  return Math.min(1, Math.max(0, 0.5 + 0.38 * n.y + 0.3 * n.dot(light)));
}

// Averages over a few pixels of the same part, so the tones come out as bands rather than speckles.
function blurred(values: Float32Array, inside: (at: number) => boolean, passes = 3) {
  let current = values;
  for (let pass = 0; pass < passes; pass++) {
    const next = new Float32Array(current.length);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const at = y * WIDTH + x;
        if (!inside(at)) continue;
        let sum = 0;
        let count = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const [nx, ny] = [x + dx, y + dy];
            if (nx < 0 || ny < 0 || nx >= WIDTH || ny >= HEIGHT || !inside(ny * WIDTH + nx)) continue;
            sum += current[ny * WIDTH + nx]!;
            count++;
          }
        }
        next[at] = sum / count;
      }
    }
    current = next;
  }
  return current;
}

// ---------- outlines ----------

type Loop = [number, number][];

// The outlines of the pixels where `mask` is set, as closed loops along the pixels' edges, with the mask on the left
// of each, so holes run the other way round and fill with the non-zero rule. Loops smaller than `smallest` pixels are
// left out.
function outlines(mask: (x: number, y: number) => boolean, smallest = 6): Loop[] {
  const set = (x: number, y: number) => x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT && mask(x, y);
  // Each edge from one corner to the next, keyed by where it starts.
  const next = new Map<number, number[]>();
  const key = (x: number, y: number) => y * (WIDTH + 1) + x;
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const list = next.get(key(x0, y0)) ?? [];
    list.push(key(x1, y1));
    next.set(key(x0, y0), list);
  };
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (!set(x, y)) continue;
      // y counts up the picture here, so going round a pixel anticlockwise keeps it on the left.
      if (!set(x, y - 1)) edge(x, y, x + 1, y);
      if (!set(x + 1, y)) edge(x + 1, y, x + 1, y + 1);
      if (!set(x, y + 1)) edge(x + 1, y + 1, x, y + 1);
      if (!set(x - 1, y)) edge(x, y + 1, x, y);
    }
  }
  const loops: Loop[] = [];
  for (const [start, ends] of next) {
    while (ends.length > 0) {
      const loop: Loop = [];
      let at = start;
      let to = ends.pop()!;
      for (;;) {
        loop.push([at % (WIDTH + 1), Math.floor(at / (WIDTH + 1))]);
        at = to;
        if (at === start) break;
        const options = next.get(at)!;
        to = options.pop()!;
      }
      const area = loop.reduce((sum, [x, y], i) => {
        const [nx, ny] = loop[(i + 1) % loop.length]!;
        return sum + x * ny - nx * y;
      }, 0);
      if (Math.abs(area) / 2 >= smallest) loops.push(loop);
    }
  }
  return loops;
}

// Fewer points, none further than `tolerance` pixels from the outline they replace. The loop goes through the middle
// of each pixel's edge first, which turns its steps into slopes.
function simplify(stepped: Loop, tolerance = 0.7): Loop {
  const loop = stepped.map(([x, y], i): [number, number] => {
    const [nx, ny] = stepped[(i + 1) % stepped.length]!;
    return [(x + nx) / 2, (y + ny) / 2];
  });
  const reduce = (points: Loop): Loop => {
    if (points.length < 3) return points;
    const [a, b] = [points[0]!, points[points.length - 1]!];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const size = Math.hypot(dx, dy) || 1;
    let far = 0;
    let index = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const [px, py] = points[i]!;
      const distance = size > 1e-9 ? Math.abs(dy * (px - a[0]) - dx * (py - a[1])) / size : Math.hypot(px - a[0], py - a[1]);
      if (distance > far) {
        far = distance;
        index = i;
      }
    }
    if (far <= tolerance) return [a, b];
    return [...reduce(points.slice(0, index + 1)).slice(0, -1), ...reduce(points.slice(index))];
  };
  // Split the loop at its two furthest-apart points, so neither half starts and ends at the same place.
  let opposite = 0;
  let far = 0;
  loop.forEach(([x, y], i) => {
    const distance = Math.hypot(x - loop[0]![0], y - loop[0]![1]);
    if (distance > far) {
      far = distance;
      opposite = i;
    }
  });
  const first = reduce(loop.slice(0, opposite + 1));
  const second = reduce([...loop.slice(opposite), loop[0]!]);
  return [...first.slice(0, -1), ...second.slice(0, -1)];
}

// Loops as an SVG path in millimetres from the ground under the middle of the car, y down, with relative moves so the
// numbers stay short.
function path(loops: Loop[]): string {
  return loops
    .map((loop) => simplify(loop))
    .filter((loop) => loop.length >= 3)
    .map((loop) => {
      const mm = loop.map(([x, y]): [number, number] => [Math.round((FROM.z + x * PIXEL) * 1000), Math.round(-(FROM.y + y * PIXEL) * 1000)]);
      let out = `M${mm[0]![0]} ${mm[0]![1]}`;
      for (let i = 1; i < mm.length; i++) out += `l${mm[i]![0] - mm[i - 1]![0]} ${mm[i]![1] - mm[i - 1]![1]}`;
      return `${out}z`;
    })
    .join('');
}

// ---------- the rack ----------

// The top of the car along its centre line, the way the garage's `under` finds the roof and glass under a point.
function centreLine(triangles: Triangle[]) {
  const STEP = 0.005;
  const top = new Map<number, number>();
  for (const t of triangles) {
    if (['tyre', 'wheel', 'disc', 'caliper'].includes(t.part)) continue;
    const corners = [t.a, t.b, t.c];
    const crossings: Vector3[] = [];
    for (let i = 0; i < 3; i++) {
      const [p, q] = [corners[i]!, corners[(i + 1) % 3]!];
      if ((p.x <= 0 && q.x >= 0) || (p.x >= 0 && q.x <= 0)) {
        const k = p.x === q.x ? 0 : p.x / (p.x - q.x);
        crossings.push(new Vector3().lerpVectors(p, q, k));
      }
    }
    if (crossings.length < 2) continue;
    const [p, q] = [crossings[0]!, crossings[1]!];
    const steps = Math.max(1, Math.ceil(Math.abs(q.z - p.z) / STEP));
    for (let i = 0; i <= steps; i++) {
      const point = new Vector3().lerpVectors(p, q, i / steps);
      const bin = Math.round(point.z / STEP);
      if (point.y > (top.get(bin) ?? -Infinity)) top.set(bin, point.y);
    }
  }
  return (z: number) => top.get(Math.round(z / STEP)) ?? -Infinity;
}

function fitRack(triangles: Triangle[]) {
  const roof = centreLine(triangles);
  const centre = { z: BOARD_Z, y: roof(BOARD_Z) };
  const slope = (roof(BOARD_Z + 0.05) - roof(BOARD_Z - 0.05)) / 0.1;
  const up = new Vector3(0, 1, -slope).normalize();
  const reach = BOARD_CLEARANCE + BOARD_THICKNESS + AXLE_HEIGHT;
  const mount = { z: centre.z + up.z * reach, y: centre.y + up.y * reach };

  const profile: { z: number; y: number }[] = [];
  for (let z = mount.z - 1.6; z <= mount.z - 0.45; z += 0.015) profile.push({ z, y: roof(z) });
  const nearest = (pitch: number) => {
    const axle = { z: mount.z - WHEELBASE * Math.cos(pitch), y: mount.y + WHEELBASE * Math.sin(pitch) };
    let best = profile[0]!;
    const distance = (point: { z: number; y: number }) => Math.hypot(point.z - axle.z, point.y - axle.y);
    for (const point of profile) if (distance(point) < distance(best)) best = point;
    return { axle, point: best, gap: distance(best) - WHEEL_RADIUS };
  };
  let low = -0.7;
  let high = 0.5;
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (nearest(middle).gap < CRADLE_HEIGHT) low = middle;
    else high = middle;
  }
  const pitch = (low + high) / 2;
  const rest = nearest(pitch);
  const out = new Vector3(0, rest.axle.y - rest.point.y, rest.axle.z - rest.point.z).normalize();
  // In the drawing's terms: metres, x forward, y down.
  const round = (value: number) => Math.round(value * 10000) / 10000;
  return {
    fork: [round(mount.z), round(-mount.y)],
    lean: round(Math.atan(slope)),
    pitch: round(pitch),
    cradle: [round(rest.point.z), round(-rest.point.y)],
    out: [round(out.z), round(-out.y)],
  };
}

// ---------- the file ----------

const triangles = await load();
const { part, normal } = rasterise(triangles);
const facing = (at: number) => new Vector3(normal[at * 3]!, normal[at * 3 + 1]!, normal[at * 3 + 2]!);
const shade = new Float32Array(WIDTH * HEIGHT);
for (let at = 0; at < shade.length; at++) if (part[at]) shade[at] = brightness(facing(at));
const tone = blurred(shade, (at) => part[at] === 'paint' || part[at] === 'wheel' || part[at] === 'glass');
const is = (name: string) => (x: number, y: number) => part[y * WIDTH + x] === name;
const toned = (name: string, test: (value: number) => boolean) => (x: number, y: number) => part[y * WIDTH + x] === name && test(tone[y * WIDTH + x]!);

const parts = {
  silhouette: path(outlines((x, y) => part[y * WIDTH + x] !== '')),
  tyre: path(outlines(is('tyre'))),
  wheel: path(outlines(is('wheel'))),
  wheelLight: path(outlines(toned('wheel', (value) => value > 0.62))),
  disc: path(outlines(is('disc'))),
  caliper: path(outlines(is('caliper'))),
  paint: path(outlines(is('paint'))),
  paintDark: path(outlines(toned('paint', (value) => value < 0.45), 12)),
  paintLight: path(outlines(toned('paint', (value) => value > 0.75), 12)),
  paintShine: path(outlines(toned('paint', (value) => value > 0.9), 12)),
  trim: path(outlines(is('trim'))),
  chrome: path(outlines(is('chrome'))),
  glass: path(outlines(is('glass'))),
  glassLight: path(outlines(toned('glass', (value) => value > 0.8), 12)),
  headlight: path(outlines(is('headlight'))),
  red: path(outlines(is('red'))),
};
const rack = fitRack(triangles);

const source = `// Generated by scripts/models/trace-911.ts from public/models/911.glb: run that again rather than editing this.
//
// The 911 from its right side, nose towards +x, traced from the model as SVG paths: what each material covers, and
// where the paint, the wheels and the glass face the light. Millimetres from the ground under the middle of the car,
// y down.
export const SIDE_911 = {
${Object.entries(parts)
  .map(([name, d]) => `  ${name}: '${d}',`)
  .join('\n')}
} as const;

// The roof rack as the garage fits it, in metres, x forward and y down: the fork mount's thru-axle, how far the board
// leans with the roof, the bike's pitch with its rear tyre on the cradle (positive is tail up), where the cradle's cup
// sits on the rear window, and the way out from the window there.
export const RACK_911 = ${JSON.stringify(rack).replaceAll('"', '').replaceAll(':', ': ').replaceAll(',', ', ')} as const;
`;
await writeFile(OUT, source);
console.log(`Wrote ${OUT}: ${(source.length / 1024).toFixed(1)} kB`, rack);
