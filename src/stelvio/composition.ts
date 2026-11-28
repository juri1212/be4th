// The painting as a list of strokes in the order they go on, each with its moment on the clock, so the painting can
// be scrubbed as well as played. Units are millimetres on an 80 × 100 cm canvas, with y pointing down.

export const CANVAS = { width: 800, height: 1000 } as const;

export type Vec = readonly [number, number];
export type RGB = readonly [number, number, number];
export type Tool = 'pencil' | 'knife' | 'paver' | 'liner' | 'detail';

export interface PaintStroke {
  type: 'paint';
  tool: Tool;
  // The centreline, STEP apart, from where the tool lands to where it lifts.
  points: Vec[];
  length: number;
  // Half the stroke's width at its widest, and at each point.
  width: number;
  widths: number[];
  color: RGB;
  // A second colour dragged along in bands, the way a knife picks up what's next to it on the palette.
  streak: RGB;
  streakAmount: number;
  // How thick the paint is, in millimetres.
  thickness: number;
  // How torn the edges are, the ridges at the sides, how much of the paint beneath is scraped away, and the grooves.
  rag: number;
  lip: number;
  cover: number;
  grain: number;
  // The paint heaped where the tool lifts, how much the stroke runs dry towards its end, and how far the middle of
  // the front leads.
  lump: number;
  dry: number;
  front: number;
  // Graphite rather than paint: no relief, just a grey line.
  pencil: boolean;
  // For a machine rather than a hand: when it reaches each point, as a share of the stroke's time.
  timing?: number[];
  seed: number;
  start: number;
  end: number;
}

export type Sprite = 'car' | 'cyclist';

// The tiny figures, painted last with a fine brush, like the ones in Werner Bronkhorst's paintings.
export interface Miniature {
  type: 'miniature';
  tool: 'detail';
  sprite: Sprite;
  at: Vec;
  // Direction of travel, in radians.
  angle: number;
  seed: number;
  start: number;
  end: number;
}

export type Stroke = PaintStroke | Miniature;

export interface Step {
  title: string;
  text: string;
  from: number;
}

// The part of the canvas in view, as its centre and how far it is zoomed in.
export interface View {
  x: number;
  y: number;
  zoom: number;
}

export const STEP = 2;
export const ROAD_WIDTH = 12;

// ---------- small maths ----------

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => t * t * (3 - 2 * t);
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
// A knife sets off fast and slows as the paint drags on it.
export const easeOut = (t: number) => 1 - (1 - t) ** 2.2;

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k];
const length = (a: Vec) => Math.hypot(a[0], a[1]);
const normalize = (a: Vec): Vec => scale(a, 1 / (length(a) || 1));

function hex(color: string): RGB {
  const value = Number.parseInt(color.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

// Seeded, so the painting comes out the same every time and on every device.
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cubic(out: Vec[], p0: Vec, p1: Vec, p2: Vec, p3: Vec, steps = 48) {
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
  }
}

// The same line with its points `step` apart.
function resample(points: Vec[], step = STEP): Vec[] {
  const out: Vec[] = [points[0]!];
  let carried = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const segment = length(sub(b, a));
    let at = step - carried;
    while (at <= segment) {
      out.push(add(a, scale(sub(b, a), at / segment)));
      at += step;
    }
    carried = segment - (at - step);
  }
  const last = points[points.length - 1]!;
  if (length(sub(last, out[out.length - 1]!)) > step * 0.25) out.push(last);
  return out;
}

const polylineLength = (points: Vec[]) => points.reduce((sum, point, i) => (i === 0 ? 0 : sum + length(sub(point, points[i - 1]!))), 0);

// Where on a line `distance` along it, and which way it runs there.
export function along(points: Vec[], distance: number): { at: Vec; angle: number } {
  const index = Math.min(points.length - 2, Math.max(0, Math.floor(distance / STEP)));
  const a = points[index]!;
  const b = points[index + 1]!;
  const t = clamp01(distance / STEP - index);
  return { at: add(a, scale(sub(b, a), t)), angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

// Like `along`, but carrying straight on past either end.
function beyond(points: Vec[], distance: number): Vec {
  const end = (points.length - 1) * STEP;
  if (distance >= 0 && distance <= end) return along(points, distance).at;
  const [a, b] = distance < 0 ? [points[0]!, points[1]!] : [points[points.length - 2]!, points[points.length - 1]!];
  const direction = normalize(sub(b, a));
  return distance < 0 ? add(points[0]!, scale(direction, distance)) : add(points[points.length - 1]!, scale(direction, distance - end));
}

// ---------- the road ----------

interface Hairpin {
  // Which side the road turns on: 1 for the right, -1 for the left.
  side: 1 | -1;
  at: Vec;
  r: number;
  // How much wider than tall the bend is.
  stretch: number;
}

// The bends, from the bottom of the canvas to the top. Two wide ones on the way in, then the ladder the pass is
// known for, tighter towards the top. The real north ramp has 48 hairpins; the canvas has room for about a dozen.
function hairpins(rand: () => number): Hairpin[] {
  const out: Hairpin[] = [
    { side: -1, at: [165, 806], r: 46, stretch: 1.1 },
    { side: 1, at: [652, 700], r: 34, stretch: 1.15 },
  ];
  let y = 666;
  for (let k = 0; y > 150; k++) {
    const side = k % 2 === 0 ? -1 : 1;
    // 0 at the foot of the ladder, 1 at the top, where the bends are tighter and the road further away.
    const depth = clamp01((620 - y) / 480);
    const r = lerp(25, 19.5, depth);
    const center = y - (8 + rand() * 10) - r;
    // The ladder wanders across the slope, and no two stretches are the same length.
    const middle = 482 + 56 * Math.sin((666 - center) / 150 + 0.5);
    const reach = lerp(160, 108, depth) * (0.78 + rand() * 0.44);
    out.push({ side, at: [middle + side * reach, center], r, stretch: 1.02 + rand() * 0.2 });
    y = center - r;
  }
  return out;
}

const HAIRPINS = hairpins(random(1825));
export const HAIRPIN_COUNT = HAIRPINS.length;

function traverse(out: Vec[], p0: Vec, d0: Vec, p3: Vec, d3: Vec, sag: number) {
  const mid: Vec = [(p0[0] + p3[0]) / 2, (p0[1] + p3[1]) / 2 + sag];
  const tangent = normalize(sub(p3, p0));
  const k1 = length(sub(mid, p0)) * 0.42;
  const k2 = length(sub(p3, mid)) * 0.42;
  cubic(out, p0, add(p0, scale(d0, k1)), sub(mid, scale(tangent, k1)), mid);
  cubic(out, mid, add(mid, scale(tangent, k2)), sub(p3, scale(d3, k2)), p3);
}

function bend(out: Vec[], { side, at: [cx, cy], r, stretch }: Hairpin) {
  const steps = 40;
  for (let i = 1; i <= steps; i++) {
    const phi = Math.PI / 2 - side * ((Math.PI * i) / steps);
    out.push([cx + r * stretch * Math.cos(phi), cy + r * Math.sin(phi)]);
  }
}

function buildRoad(): Vec[] {
  const rand = random(1820);
  const start: Vec = [548, 1036];
  const out: Vec[] = [start];
  const first = HAIRPINS[0]!;
  const firstEntry: Vec = [first.at[0], first.at[1] + first.r];
  cubic(out, start, [520, 950], [firstEntry[0] + 220, firstEntry[1] + 8], firstEntry);
  HAIRPINS.forEach((hairpin, index) => {
    bend(out, hairpin);
    const exit: Vec = [hairpin.at[0], hairpin.at[1] - hairpin.r];
    const heading: Vec = [-hairpin.side, 0];
    const next = HAIRPINS[index + 1];
    if (next) {
      const long = Math.abs(next.at[0] - exit[0]) > 400;
      traverse(out, exit, heading, [next.at[0], next.at[1] + next.r], heading, (rand() - 0.5) * (long ? 40 : 14));
    } else {
      // Over the top and out of the picture towards the pass.
      cubic(out, exit, add(exit, scale(heading, 90)), [exit[0] + heading[0] * 120, 40], [exit[0] + heading[0] * 110, -40]);
    }
  });
  return resample(out);
}

export const ROAD = buildRoad();
// The road narrows a little towards the top of the canvas, the way it does further up the slope.
export const roadWidth = (y: number) => ROAD_WIDTH * lerp(0.84, 1.1, clamp01(y / CANVAS.height));
export const ROAD_LENGTH = polylineLength(ROAD);

// The point on the road nearest to `target`, and its direction of travel uphill.
function onRoad(target: Vec) {
  let best = 0;
  let bestDistance = Infinity;
  ROAD.forEach((point, index) => {
    const distance = length(sub(point, target));
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return along(ROAD, best * STEP);
}

// ---------- the strokes ----------

const PALETTE = {
  pencil: hex('#55555c'),
  greens: ['#78b644', '#71af40', '#7fbd49', '#6aa93d', '#74b342'].map(hex),
  greenStreaks: ['#b4d34f', '#a3c94b', '#5e9c38'].map(hex),
  light: hex('#9fcb52'),
  lightStreak: hex('#d7e36a'),
  shade: hex('#4f8f39'),
  shadeStreak: hex('#3f7d33'),
  greys: ['#b2b8bd', '#a5acb2', '#bfc3c4', '#9aa2a9'].map(hex),
  greyStreaks: ['#dde2e5', '#8a9299', '#c9c3b8'].map(hex),
  rock: hex('#7c858d'),
  snow: hex('#f3f2ec'),
  snowStreak: hex('#c4d0db'),
  road: hex('#2b2a2a'),
  roadStreak: hex('#3b3a39'),
  wall: hex('#e6e3da'),
  wallStreak: hex('#c9c5bb'),
} as const;

const pick = <T>(rand: () => number, items: readonly T[]) => items[Math.floor(rand() * items.length)]!;

// A gently bending line through `center`.
function sweep(center: Vec, angle: number, span: number, curve: number): Vec[] {
  const steps = Math.max(2, Math.ceil(span / STEP));
  const points: Vec[] = [[0, 0]];
  for (let i = 0; i < steps; i++) {
    const heading = angle + curve * (i / steps - 0.5);
    const last = points[points.length - 1]!;
    points.push([last[0] + Math.cos(heading) * STEP, last[1] + Math.sin(heading) * STEP]);
  }
  const middle = points[Math.floor(points.length / 2)]!;
  return points.map((point) => add(sub(point, middle), center));
}

// A knife stroke's width along its length: it swells as the blade flattens onto the canvas, then narrows as it lifts.
function taper(rand: () => number, count: number, width: number): number[] {
  const narrowing = 0.1 + rand() * 0.18;
  const phase = rand() * 6;
  return Array.from({ length: count }, (_, i) => {
    const t = i / Math.max(1, count - 1);
    return width * (0.88 + 0.12 * Math.sin(Math.PI * Math.min(1, t * 2.4))) * (1 - narrowing * t ** 1.6) * (1 + 0.04 * Math.sin(t * 7 + phase));
  });
}

// Grass gives way to scree towards the top left, below the pass.
const isScree = ([x, y]: Vec) => y < 470 - 0.58 * x + 34 * Math.sin(x / 85);

// Which way the slope's contours run: the way the grass gets painted.
const contour = ([x, y]: Vec) => -0.08 + 0.2 * Math.sin(x / 260 + y / 330);

type Draft = Omit<PaintStroke, 'type' | 'length' | 'start' | 'end'>;

const KNIFE = { tool: 'knife', rag: 1, lip: 0.45, cover: 0.86, grain: 0.14, lump: 1.1, dry: 0, front: 0.22, pencil: false } as const;

// The part of a line on the canvas, give or take `margin`: past the edge the knife would only be painting air, and
// the hand would be out of the picture.
function onCanvas(points: Vec[], margin: number): Vec[] {
  const inside = ([x, y]: Vec) => x > -margin && x < CANVAS.width + margin && y > -margin && y < CANVAS.height + margin;
  const first = points.findIndex(inside);
  const last = points.findLastIndex(inside);
  return first < 0 || last - first < 8 ? points : points.slice(first, last + 1);
}

function knife(rand: () => number, line: Vec[], width: number, color: RGB, streak: RGB, extra: Partial<Draft> = {}): Draft {
  const points = onCanvas(line, 20);
  return {
    ...KNIFE,
    points,
    width,
    widths: taper(rand, points.length, width),
    color,
    streak,
    streakAmount: 0.35 + rand() * 0.5,
    thickness: 3 + rand() * 0.8,
    lump: 0.8 + rand() * 0.9,
    seed: rand() * 100,
    ...extra,
  };
}

const middleOf = (draft: Draft) => draft.points[Math.floor(draft.points.length / 2)]!;

// Which parts of the canvas some paint already covers, in 10 mm cells, so no primer is left showing.
function coverage() {
  const size = 10;
  const columns = CANVAS.width / size;
  const rows = CANVAS.height / size;
  const covered = new Uint8Array(columns * rows);
  return {
    add(draft: Draft) {
      for (let i = 0; i < draft.points.length; i = i === draft.points.length - 1 ? i + 1 : Math.min(i + 3, draft.points.length - 1)) {
        const [px, py] = draft.points[i]!;
        // Short of the full width: the edges are torn, and a bare sliver between strokes would show.
        const reach = draft.widths[i]! * 0.75;
        for (let row = Math.max(0, Math.floor((py - reach) / size)); row <= Math.min(rows - 1, Math.floor((py + reach) / size)); row++) {
          for (let column = Math.max(0, Math.floor((px - reach) / size)); column <= Math.min(columns - 1, Math.floor((px + reach) / size)); column++) {
            if (Math.hypot((column + 0.5) * size - px, (row + 0.5) * size - py) <= reach) covered[row * columns + column] = 1;
          }
        }
      }
    },
    // The first bare cell from the bottom, if there is one.
    bare(): Vec | null {
      for (let row = rows - 1; row >= 0; row--) {
        for (let column = 0; column < columns; column++) if (!covered[row * columns + column]) return [(column + 0.5) * size, (row + 0.5) * size];
      }
      return null;
    },
  };
}

function background(rand: () => number) {
  const meadow: Draft[] = [];
  const scree: Draft[] = [];
  const cover = coverage();

  const stroke = (center: Vec) => {
    if (isScree(center)) {
      // Scree runs down the fall line, from the top left.
      const angle = 0.9 + (rand() - 0.5) * 0.9 + (rand() < 0.5 ? Math.PI : 0);
      const points = sweep(center, angle, 230 + rand() * 130, (rand() - 0.5) * 1.1);
      scree.push(knife(rand, points, 54 + rand() * 24, pick(rand, PALETTE.greys), pick(rand, PALETTE.greyStreaks)));
      cover.add(scree[scree.length - 1]!);
    } else {
      // Mostly along the contours, now and then straight down the slope.
      const steep = rand() < 0.1;
      const angle = (steep ? 1.4 + (rand() - 0.5) * 0.7 : contour(center) + (rand() - 0.5) * 0.4) + (rand() < 0.5 ? Math.PI : 0);
      const points = sweep(center, angle, 300 + rand() * 180, (rand() - 0.5) * 1.1);
      meadow.push(knife(rand, points, 66 + rand() * 30, pick(rand, PALETTE.greens), pick(rand, PALETTE.greenStreaks)));
      cover.add(meadow[meadow.length - 1]!);
    }
  };

  // Well spread first, then into whatever gaps are left.
  const centers: Vec[] = [];
  for (let tries = 0; tries < 3000 && centers.length < 40; tries++) {
    const center: Vec = [-20 + rand() * 840, -20 + rand() * 1040];
    if (centers.every((other) => length(sub(other, center)) > 135)) centers.push(center);
  }
  centers.forEach(stroke);
  for (let gap = cover.bare(), guard = 0; gap && guard < 200; gap = cover.bare(), guard++) stroke(gap);

  // The painter works up the slope, and down the scree from the top.
  const lowest = (a: Draft, b: Draft) => middleOf(b)[1] - middleOf(a)[1];
  meadow.sort(lowest);
  scree.sort((a, b) => -lowest(a, b));

  // Light and shade over the grass: two long sweeps, then shorter strokes between the bends.
  const accents: Draft[] = [
    knife(rand, sweep([70, 900], 1.75, 460, 0.7).reverse(), 72, PALETTE.light, PALETTE.lightStreak, { streakAmount: 0.8, thickness: 4 }),
    knife(rand, sweep([745, 560], 1.45, 520, -0.6), 62, PALETTE.light, PALETTE.lightStreak, { streakAmount: 0.7, thickness: 3.8 }),
  ];
  for (let i = 0; i < 5; i++) {
    let center: Vec;
    do center = [60 + rand() * 680, 380 + rand() * 640];
    while (isScree(center));
    const dark = i % 3 === 2;
    accents.push(
      knife(rand, sweep(center, contour(center) + (rand() - 0.5) * 0.5, 150 + rand() * 120, (rand() - 0.5) * 0.9), 26 + rand() * 18, dark ? PALETTE.shade : PALETTE.light, dark ? PALETTE.shadeStreak : PALETTE.lightStreak, {
        thickness: 3.4 + rand(),
        streakAmount: 0.6,
      }),
    );
  }

  const rocks: Draft[] = [];
  for (let i = 0; i < 6; i++) {
    let center: Vec;
    do center = [rand() * 420, rand() * 380];
    while (!isScree(center));
    const light = i % 2 === 0;
    rocks.push(
      knife(rand, sweep(center, 0.5 + rand() * 0.8, 110 + rand() * 90, (rand() - 0.5) * 0.9), 22 + rand() * 16, light ? PALETTE.greys[3]! : PALETTE.rock, light ? PALETTE.snow : PALETTE.greys[2]!, {
        thickness: 3.6 + rand(),
      }),
    );
  }
  // Snow on the ground above the pass, thick, with heavy ridges where the knife lifted.
  const snow: Draft[] = [
    knife(rand, sweep([110, 60], 0.15, 300, 0.6), 66, PALETTE.snow, PALETTE.snowStreak, { thickness: 4.6, lump: 2, streakAmount: 0.6 }),
    knife(rand, sweep([320, 18], -0.05, 240, -0.4).reverse(), 48, PALETTE.snow, PALETTE.snowStreak, { thickness: 4.4, lump: 1.8, streakAmount: 0.5 }),
    knife(rand, sweep([36, 230], 1.25, 190, 0.7), 40, PALETTE.snow, PALETTE.snowStreak, { thickness: 4.2, lump: 1.6, streakAmount: 0.5 }),
    knife(rand, sweep([775, 24], 2.6, 170, 0.5), 44, PALETTE.snow, PALETTE.snowStreak, { thickness: 4.2, lump: 1.5, streakAmount: 0.5 }),
  ];
  return { meadow: [...meadow, ...accents], scree: [...scree, ...rocks, ...snow] };
}

// How far the paver carries on past the top of the canvas, so the roller behind it leaves the picture too.
const RUN_OUT = 110;

// The road in one go, laid by a paver driving up from below the canvas and out over the top. Its screed leaves
// straighter edges and a smoother top than a brush would, and it slows down for the bends.
function paving(rand: () => number): Draft {
  const end = ROAD[ROAD.length - 1]!;
  const heading = normalize(sub(end, ROAD[ROAD.length - 2]!));
  const points = [...ROAD, ...Array.from({ length: Math.ceil(RUN_OUT / STEP) }, (_, i) => add(end, scale(heading, (i + 1) * STEP)))];
  const phase = rand() * 6;
  const widths = points.map((point, i) => roadWidth(point[1]) * (1 + 0.02 * Math.sin(i * STEP * 0.013 + phase)));
  // How sharply the road turns at each point, smoothed so the machine brakes before a bend and speeds up after it.
  const turn = points.map((point, i) => {
    const previous = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;
    const a = Math.atan2(point[1] - previous[1], point[0] - previous[0]);
    const b = Math.atan2(next[1] - point[1], next[0] - point[0]);
    return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) / STEP;
  });
  const reach = 10;
  const smooth = turn.map((_, i) => {
    let sum = 0;
    for (let k = -reach; k <= reach; k++) sum += turn[Math.min(turn.length - 1, Math.max(0, i + k))]!;
    return sum / (reach * 2 + 1);
  });
  const timing = [0];
  for (let i = 1; i < points.length; i++) timing.push(timing[i - 1]! + 1 + 26 * smooth[i]!);
  const total = timing[timing.length - 1]!;
  return {
    tool: 'paver',
    points,
    width: ROAD_WIDTH,
    widths,
    timing: timing.map((value) => value / total),
    color: PALETTE.road,
    streak: PALETTE.roadStreak,
    streakAmount: 0.45,
    thickness: 4.2,
    rag: 0.3,
    lip: 0.55,
    cover: 0.75,
    grain: 0.13,
    lump: 0.25,
    dry: 0,
    front: 0,
    pencil: false,
    seed: rand() * 100,
  };
}

// The stone walls on the outside of each bend.
function wallStrokes(rand: () => number): Draft[] {
  return HAIRPINS.map(({ side, at: [cx, cy], r, stretch }) => {
    const out: Vec[] = [];
    const offset = roadWidth(cy) + 2.2;
    const apex = side > 0 ? 0 : Math.PI;
    const reach = 1.25;
    for (let i = 0; i <= 30; i++) {
      const phi = apex - side * reach + side * ((2 * reach * i) / 30);
      out.push([cx + (r * stretch + offset) * Math.cos(phi), cy + (r + offset) * Math.sin(phi)]);
    }
    const points = resample(out);
    return {
      tool: 'liner',
      points,
      width: 1.9,
      widths: points.map((_, i) => 1.9 * Math.sin(Math.PI * (0.1 + (0.8 * i) / Math.max(1, points.length - 1)))),
      color: PALETTE.wall,
      streak: PALETTE.wallStreak,
      streakAmount: 0.4,
      thickness: 1.6,
      rag: 0.5,
      lip: 0.2,
      cover: 0.3,
      grain: 0.15,
      lump: 0.6,
      dry: 0,
      front: 0.1,
      pencil: false,
      seed: rand() * 100,
    };
  });
}

function sketch(rand: () => number): Draft {
  // A hand doesn't follow a line exactly: let the pencil wander a little either side of the road.
  const phases = [rand() * 6, rand() * 6, rand() * 6];
  const points = ROAD.map((point, index) => {
    const s = index * STEP;
    const next = ROAD[Math.min(index + 1, ROAD.length - 1)]!;
    const previous = ROAD[Math.max(index - 1, 0)]!;
    const tangent = normalize(sub(next, previous));
    const wobble = 1.1 * Math.sin(s * 0.013 + phases[0]!) + 0.6 * Math.sin(s * 0.041 + phases[1]!) + 0.3 * Math.sin(s * 0.11 + phases[2]!);
    return add(point, scale([-tangent[1], tangent[0]], wobble));
  });
  return {
    tool: 'pencil',
    points,
    width: 0.9,
    widths: points.map(() => 0.9),
    color: PALETTE.pencil,
    streak: PALETTE.pencil,
    streakAmount: 0,
    thickness: 0,
    rag: 0.2,
    lip: 0,
    cover: 0,
    grain: 0,
    lump: 0,
    dry: 0,
    front: 0,
    pencil: true,
    seed: rand() * 100,
  };
}

// ---------- the clock ----------

const CYCLIST = onRoad([390, 748]);
const CAR = onRoad([500, 360]);
// Travelling uphill, which is the direction the road was drawn in.
// How far in the view goes for each: a rider seen from above is mostly bike, two thin lines either side of a back.
const MINIATURES: { sprite: Sprite; at: Vec; angle: number; zoom: number }[] = [
  { sprite: 'cyclist', at: CYCLIST.at, angle: CYCLIST.angle, zoom: 6.5 },
  { sprite: 'car', at: CAR.at, angle: CAR.angle, zoom: 3.6 },
];

function schedule() {
  const rand = random(48);
  const strokes: Stroke[] = [];
  const steps: Step[] = [];
  const views: { at: number; view: View }[] = [];
  const whole: View = { x: CANVAS.width / 2, y: CANVAS.height / 2, zoom: 1 };
  let clock = 0.9;

  const paint = (draft: Draft, duration: number, gap: number) => {
    strokes.push({ ...draft, type: 'paint', length: polylineLength(draft.points), start: clock, end: clock + duration });
    clock += duration + gap;
  };
  // A pause while one tool is put down and the next picked up.
  const change = (seconds = 0.9) => {
    clock += seconds;
  };

  steps.push({ from: 0, title: 'Sketch', text: 'The road goes on in pencil first: two wide bends, then the hairpins stacked up the slope the way the north ramp climbs from Trafoi.' });
  paint(sketch(rand), 3.4, 0);
  change(0.8);

  // Like a timelapse that speeds up once the idea is clear: the first strokes go on slowly, the rest quicker.
  const knives = (drafts: Draft[], from: number, to: number) =>
    drafts.forEach((draft, index) => {
      const pace = lerp(from, to, ease(index / Math.max(1, drafts.length - 1)));
      paint(draft, (0.08 + polylineLength(draft.points) / 2300) * pace, index === drafts.length - 1 ? 0 : 0.04 * pace);
    });

  const { meadow, scree } = background(rand);
  steps.push({ from: clock - 0.4, title: 'Meadows', text: 'Green, laid on thick with a palette knife and left the way it lands, ridges and all.' });
  knives(meadow, 1.25, 0.42);
  change(0.5);
  steps.push({ from: clock - 0.25, title: 'Scree and snow', text: 'Grey where the grass gives out below the pass, and white above it, heaped where the knife lifts.' });
  knives(scree, 0.8, 0.5);
  change(0.9);

  steps.push({ from: clock - 0.45, title: 'The road', text: 'A tiny paver lays the asphalt in one go, in over the bottom edge and slowing for every bend, with a roller behind it. Then a line of white for the walls on the outside of the bends.' });
  paint(paving(rand), 10.5, 0);
  change(1.2);
  wallStrokes(rand).forEach((draft) => paint(draft, 0.17, 0.05));
  change(0.6);

  steps.push({ from: clock - 0.3, title: 'Miniatures', text: 'Last, with the finest brush: a rider on the climb, and a 911 on its way up with a bike on the roof.' });
  views.push({ at: clock - 0.3, view: whole });
  MINIATURES.forEach(({ sprite, at, angle, zoom }, index) => {
    const close: View = { x: at[0], y: at[1], zoom };
    clock += index === 0 ? 1.4 : 1.3;
    views.push({ at: clock - 0.15, view: close });
    strokes.push({ type: 'miniature', tool: 'detail', sprite, at, angle, seed: rand() * 100, start: clock, end: clock + 2.1 });
    clock += 2.1;
    views.push({ at: clock + 0.35, view: close });
  });
  clock += 0.35;
  views.push({ at: clock + 1.9, view: whole });
  clock += 2.4;

  return { strokes, steps, views, duration: clock };
}

const SCHEDULE = schedule();
export const STROKES = SCHEDULE.strokes;
export const STEPS = SCHEDULE.steps;
export const DURATION = SCHEDULE.duration;
const VIEWS = SCHEDULE.views;

export const stepAt = (time: number) => Math.max(0, STEPS.findLastIndex((step) => time >= step.from));

// Keeps a zoomed view on the canvas.
function contain(view: View): View {
  const halfWidth = CANVAS.width / 2 / view.zoom;
  const halfHeight = CANVAS.height / 2 / view.zoom;
  return {
    zoom: view.zoom,
    x: Math.min(CANVAS.width - halfWidth, Math.max(halfWidth, view.x)),
    y: Math.min(CANVAS.height - halfHeight, Math.max(halfHeight, view.y)),
  };
}

export function viewAt(time: number): View {
  const first = VIEWS[0]!;
  if (time <= first.at) return contain(first.view);
  for (let i = 1; i < VIEWS.length; i++) {
    const to = VIEWS[i]!;
    if (time > to.at) continue;
    const from = VIEWS[i - 1]!;
    const t = easeInOut(clamp01((time - from.at) / (to.at - from.at)));
    // Zoom moves at an even pace on a log scale, so going in feels as fast at the end as at the start.
    const zoom = Math.exp(lerp(Math.log(from.view.zoom), Math.log(to.view.zoom), t));
    // The centre keeps the point it is heading for steady on screen while the zoom changes.
    const a = contain(from.view);
    const b = contain(to.view);
    const w = from.view.zoom === to.view.zoom ? t : (1 / a.zoom - 1 / zoom) / (1 / a.zoom - 1 / b.zoom);
    return contain({ zoom, x: lerp(a.x, b.x, w), y: lerp(a.y, b.y, w) });
  }
  return contain(VIEWS[VIEWS.length - 1]!.view);
}

// How far along a stroke the tool is.
export function progress(stroke: Stroke, time: number) {
  const t = clamp01((time - stroke.start) / (stroke.end - stroke.start));
  if (stroke.type === 'miniature') return ease(t);
  if (stroke.timing) return machine(stroke.timing, t);
  return stroke.tool === 'knife' ? easeOut(t) : stroke.tool === 'pencil' ? t : easeInOut(t);
}

// How far along a machine is `t` of the way through its time, from when it reaches each point.
function machine(timing: number[], t: number) {
  let low = 0;
  let high = timing.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (timing[middle]! < t) low = middle;
    else high = middle;
  }
  const span = timing[high]! - timing[low]!;
  return (low + (span > 0 ? (t - timing[low]!) / span : 0)) / (timing.length - 1);
}

// ---------- the tool in the painter's hand ----------

export interface ToolPose {
  tool: Tool;
  x: number;
  y: number;
  angle: number;
  // The tool's size, which for the knife and the paver is the stroke's half-width.
  size: number;
  // 0 on the canvas, 1 well clear of it.
  lift: number;
  // Knives are held with the handle towards the painter, whichever way the stroke runs.
  flip: boolean;
  color: RGB;
  // The roller behind the paver.
  roller?: { x: number; y: number; angle: number };
}

function poseOn(stroke: Stroke, time: number): Omit<ToolPose, 'lift'> {
  if (stroke.type === 'miniature') {
    // The brush works over the figure from front to back, in small dabs.
    const t = progress(stroke, time);
    const half = stroke.sprite === 'car' ? 16.5 : 10;
    const sway = Math.sin(time * 31 + stroke.seed) * (stroke.sprite === 'car' ? 4.5 : 2.5);
    const [x, y] = stroke.at;
    const forward = half * (1 - 2 * t);
    const cos = Math.cos(stroke.angle);
    const sin = Math.sin(stroke.angle);
    return { tool: 'detail', x: x + cos * forward - sin * sway, y: y + sin * forward + cos * sway, angle: 0, size: 1, flip: false, color: [0.2, 0.25, 0.2] };
  }
  const head = stroke.length * progress(stroke, time);
  if (stroke.tool === 'paver') return paver(stroke, head);
  const { at, angle } = along(stroke.points, head);
  // The knife's handle goes on whichever side of the stroke is nearer the painter, at the bottom right.
  const flip = -Math.sin(angle) * 0.5 + Math.cos(angle) * 0.85 < 0;
  return { tool: stroke.tool, x: at[0], y: at[1], angle, size: stroke.tool === 'knife' ? stroke.width : 1, flip, color: stroke.color };
}

// A vehicle on the road, its back at `rear` and its front `span` further on. Pointing from one to the other, it cuts
// the bends a little, the way anything with wheels or tracks does.
function vehicle(points: Vec[], rear: number, span: number) {
  const back = beyond(points, rear);
  const front = beyond(points, rear + span);
  return { at: back, angle: Math.atan2(front[1] - back[1], front[0] - back[0]) };
}

// The paver with its screed on the end of the fresh road, and the roller a little way behind it.
function paver(stroke: PaintStroke, head: number): Omit<ToolPose, 'lift'> {
  const size = stroke.widths[Math.min(stroke.widths.length - 1, Math.round(head / STEP))]!;
  const body = vehicle(stroke.points, head, size * 2.3);
  const roller = vehicle(stroke.points, head - size * 4.6, size * 2);
  const center = beyond(stroke.points, head - size * 3.6);
  return {
    tool: 'paver',
    x: body.at[0],
    y: body.at[1],
    angle: body.angle,
    size,
    flip: false,
    color: stroke.color,
    roller: { x: center[0], y: center[1], angle: roller.angle },
  };
}

const lerpAngle = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

// Where the hand rests when it isn't painting: off the canvas, towards the painter.
function away(time: number, from: Omit<ToolPose, 'lift'>): Omit<ToolPose, 'lift'> {
  const view = viewAt(time);
  return { ...from, x: view.x + (CANVAS.width / 2 / view.zoom) * 1.6, y: view.y + (CANVAS.height / 2 / view.zoom) * 1.5 };
}

function travel(a: Omit<ToolPose, 'lift'>, b: Omit<ToolPose, 'lift'>, t: number): ToolPose {
  const e = easeInOut(t);
  return {
    ...(t < 0.5 ? a : b),
    x: lerp(a.x, b.x, e),
    y: lerp(a.y, b.y, e),
    angle: a.flip === b.flip ? lerpAngle(a.angle, b.angle, e) : e < 0.5 ? a.angle : b.angle,
    size: lerp(a.size, b.size, e),
    lift: Math.sin(Math.PI * t),
  };
}

const BY_START = [...STROKES].sort((a, b) => a.start - b.start);
// Seconds the hand takes to come in at the start and to leave at the end.
const ENTER = 0.7;

export function toolAt(time: number): ToolPose | null {
  const index = BY_START.findLastIndex((stroke) => stroke.start <= time);
  const current = BY_START[index];
  if (current && time < current.end) return { ...poseOn(current, time), lift: 0 };
  const next = BY_START[index + 1];
  if (!current) {
    if (!next || time < next.start - ENTER) return null;
    const landing = poseOn(next, next.start);
    return travel(away(time, landing), landing, (time - (next.start - ENTER)) / ENTER);
  }
  const leaving = poseOn(current, current.end);
  if (!next) {
    const t = (time - current.end) / ENTER;
    return t >= 1 ? null : travel(leaving, away(time, leaving), t);
  }
  const landing = poseOn(next, next.start);
  const t = (time - current.end) / (next.start - current.end);
  // The paver drives in and out of the picture by itself: the hand only puts the last tool down, or picks up the next.
  if (next.tool === 'paver') return t < 0.5 ? travel(leaving, away(time, leaving), t * 2) : null;
  if (current.tool === 'paver') return t < 0.5 ? null : travel(away(time, landing), landing, t * 2 - 1);
  if (current.tool === next.tool) return travel(leaving, landing, t);
  // A different tool: put this one down, then come back with the next.
  return t < 0.5 ? travel(leaving, away(time, leaving), t * 2) : travel(away(time, landing), landing, t * 2 - 1);
}
