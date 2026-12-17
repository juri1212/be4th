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
  // How far along the line there is paint, where a machine drives on past the end of it.
  paintLength?: number;
  // A stone wall's face, seen from in front, laid in stones this many millimetres high. Its width hangs straight down
  // the canvas rather than square to the line, and it is thickest along the top, under the road.
  stones?: number;
  // A parapet laid in blocks this many millimetres long, every other one whitewashed and the rest in the streak's
  // colour.
  blocks?: number;
  // How wide the rounded shoulders along its sides are, in millimetres, where a machine leaves them steeper than a
  // hand would.
  shoulder?: number;
  seed: number;
  start: number;
  end: number;
}

export type Sprite = 'car' | 'cyclist' | 'pass';

// The 911 is seen from the side, so it stands on the ground rather than lying on it: the middle of its figure, where
// `at` puts it, is this far above where its wheels touch, in millimetres at the bottom of the canvas. The drawing in
// miniatures.ts leaves the room for it.
export const CAR_STANDS = 9.9;

// The tiny figures, painted last with a fine brush, like the ones in Werner Bronkhorst's paintings.
export interface Miniature {
  type: 'miniature';
  tool: 'detail';
  sprite: Sprite;
  at: Vec;
  // Direction of travel, in radians.
  angle: number;
  // How large it is drawn: smaller further up the slope.
  scale: number;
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

const TAU = Math.PI * 2;
export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => t * t * (3 - 2 * t);
const smoothstep = (from: number, to: number, value: number) => ease(clamp01((value - from) / (to - from)));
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

// Seeded, so the motive comes out the same every time and on every device, and a painting can be painted again from
// its seed.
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

// ---------- the mountain ----------

// The pass, in the saddle between two summits, where the road goes over the top.
export const PASS: Vec = [566, 296];

// The skyline from left to right: a big summit on the left, a smaller one on the right, the pass between them.
const SKYLINE: Vec[] = [
  [-40, 330],
  [30, 262],
  [92, 176],
  [150, 118],
  [204, 60],
  [246, 96],
  [300, 128],
  [352, 146],
  [410, 186],
  [468, 238],
  [520, 276],
  PASS,
  [606, 284],
  [650, 238],
  [694, 172],
  [734, 124],
  [770, 152],
  [840, 226],
];
const SUMMITS = [4, 15];

// How far down the skyline is above `x`, looked up from every whole millimetre: its corners all fall on one, so it is
// exact in between. Every point of every stroke is checked against it, to keep the mountain's edge clean.
const SKYLINE_FROM = SKYLINE[0]![0];
const SKYLINE_HEIGHTS = Array.from({ length: SKYLINE[SKYLINE.length - 1]![0] - SKYLINE_FROM + 1 }, (_, i) => {
  const x = SKYLINE_FROM + i;
  const to = SKYLINE.findIndex(([bx]) => x <= bx);
  if (to < 1) return SKYLINE[0]![1];
  const [[ax, ay], [bx, by]] = [SKYLINE[to - 1]!, SKYLINE[to]!];
  return ay + ((by - ay) * (x - ax)) / (bx - ax);
});
function skyline(x: number): number {
  const t = Math.min(SKYLINE_HEIGHTS.length - 1, Math.max(0, x - SKYLINE_FROM));
  const i = Math.min(SKYLINE_HEIGHTS.length - 2, Math.floor(t));
  return lerp(SKYLINE_HEIGHTS[i]!, SKYLINE_HEIGHTS[i + 1]!, t - i);
}

// The mountain's outline on the canvas, for whatever should disappear behind the skyline.
export const MOUNTAIN_OUTLINE = `M0 ${skyline(0)} ${SKYLINE.filter(([x]) => x > 0 && x < CANVAS.width)
  .map(([x, y]) => `L${x} ${y}`)
  .join(' ')} L${CANVAS.width} ${skyline(CANVAS.width)} L${CANVAS.width} ${CANVAS.height} L0 ${CANVAS.height} Z`;

// How large things are drawn on the slope compared with the bottom of the canvas: up by the pass, which is further
// away, under half the size.
export const perspective = (y: number) => lerp(0.45, 1.12, clamp01((y - PASS[1]) / (CANVAS.height - PASS[1])));

// ---------- the road ----------

interface Hairpin {
  // Which side of the ladder the bend is on: 1 for the right, -1 for the left.
  side: 1 | -1;
  at: Vec;
  // The radius of the road's centreline round the bend, up and down the canvas.
  r: number;
  // How much wider than tall the bend looks: it lies flat on the slope, which is seen at a slant.
  stretch: number;
  // How far the bend is turned, in radians: each one is built where the ground allows, not square to the slope.
  tilt: number;
}

export const roadWidth = (y: number) => ROAD_WIDTH * perspective(y);

// How much a leg of the ladder climbs, on average, for every millimetre it crosses the canvas. Seen from below, the
// legs slant up towards the bend they are heading for, so each pair closes in to a point at the bend between them and
// opens out at the other end: the zigzag of the Stelvio, rather than a stack of level lines. Each leg climbs at its
// own rate, steeper where the ground is.
const GRADE = 0.052;

// The bends, from the bottom of the canvas to the top. Two wide ones in the valley, then the ladder up the headwall
// the pass is known for: tight hairpins, barely wider inside than the road, stacked one above the other and drawing
// in towards the saddle, smaller the further away they get. The real north ramp has 48 hairpins, most of them above
// Trafoi; the canvas has room for about a dozen.
function hairpins(rand: () => number): Hairpin[] {
  const out: Hairpin[] = [
    { side: -1, at: [165, 806], r: 46, stretch: 1.1, tilt: 0 },
    { side: 1, at: [652, 700], r: 30, stretch: 1.25, tilt: 0.06 },
  ];
  const foot = out[1]!.at[1];
  // How far the rib of rock on each side stands out from the gully, as a share of the reach. Each wanders in and out
  // on its own as the ladder climbs, so the bends on one side never line up with each other, or with the other side.
  const rib = { [-1]: 0, [1]: 0 };
  for (;;) {
    const last = out[out.length - 1]!;
    const side = last.side === 1 ? -1 : 1;
    rib[side] = Math.max(-0.38, Math.min(0.38, rib[side] * 0.45 + (rand() - 0.5) * 0.8));
    // Placed where it would be from a first guess at its height, then again from where that put it.
    let y = last.at[1] - 40 * perspective(last.at[1]);
    let x = 0;
    let r = 0;
    // Nothing on the real slope repeats: how far out the bend is, how tight, how steeply the leg up to it climbs.
    const [tight, steep] = [rand(), rand()];
    for (let pass = 0; pass < 3; pass++) {
      const size = perspective(y);
      // 0 at the foot of the ladder, 1 at the pass.
      const depth = clamp01((foot - y) / (foot - PASS[1]));
      // The ladder climbs a gully that winds up towards the saddle and narrows towards the top. Its sides are ribs of
      // rock that stand out further on one side, then on the other, so the bends never line up like a ladder's.
      const spine = lerp(468, PASS[0] - 8, depth ** 0.8) + 38 * Math.sin(depth * 4.6 + 0.9) * (1 - depth) ** 0.7;
      const lean = 1 + side * 0.2 * Math.sin(depth * 5.5 + 2.2);
      const reach = 218 * size * lerp(1, 0.68, depth ** 1.4) * lean * (1 + rib[side]);
      x = spine + side * reach;
      // Never so close to the last bend that the leg between them is gone.
      const shortest = 150 * size;
      if (Math.abs(x - last.at[0]) < shortest) x = last.at[0] + side * shortest;
      r = roadWidth(y) * (1.36 + tight * 0.55);
      // Two radii, for the road to come round, and what the leg climbs on its way across.
      const rise = last.r + r + GRADE * Math.abs(x - last.at[0]) * (0.55 + steep * 1.0);
      y = last.at[1] - rise;
    }
    // Room left above for the last stretch up into the saddle.
    if (y - r < PASS[1] + 52 * perspective(y)) break;
    out.push({ side, at: [x, y], r, stretch: 1.1 + rand() * 0.42, tilt: (rand() - 0.5) * 0.42 });
  }
  return out;
}

const HAIRPINS = hairpins(random(1234));
export const HAIRPIN_COUNT = HAIRPINS.length;

// Where a bend's centreline is at `phi`, and which way the road runs there: round a bend on the left with the angle
// going up, and round one on the right with it going down, so either way it comes in at the bottom and leaves at the
// top.
const rotate = ([x, y]: Vec, angle: number): Vec => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
const onBend = ({ at, r, stretch, tilt }: Hairpin, phi: number): Vec => add(at, rotate([r * stretch * Math.cos(phi), r * Math.sin(phi)], tilt));
const roundBend = ({ side, r, stretch, tilt }: Hairpin, phi: number): Vec => normalize(rotate([side * r * stretch * Math.sin(phi), -side * r * Math.cos(phi)], tilt));

// The angle on a bend where the road, going round it, sets off straight for `p`, or arrives straight from it.
function tangent(bend: Hairpin, p: Vec, leaving: boolean): number {
  const [lx, ly] = rotate(sub(p, bend.at), -bend.tilt);
  const q: Vec = [lx / (bend.r * bend.stretch), ly / bend.r];
  const base = Math.atan2(q[1], q[0]);
  const spread = Math.acos(Math.min(1, 1 / length(q)));
  const candidates = [base + spread, base - spread];
  return (
    candidates.find((phi) => {
      const [dx, dy] = roundBend(bend, phi);
      const [px, py] = sub(p, onBend(bend, phi));
      return (dx * px + dy * py > 0) === leaving;
    }) ?? candidates[0]!
  );
}

// The straight between two bends, touching both: where it leaves the first and where it reaches the second.
function legBetween(from: Hairpin, to: Hairpin): [number, number] {
  let leave = 0;
  let arrive = tangent(to, from.at, false);
  for (let k = 0; k < 10; k++) {
    leave = tangent(from, onBend(to, arrive), true);
    arrive = tangent(to, onBend(from, leave), false);
  }
  return [leave, arrive];
}

// Round a bend the way the road goes, from one angle to another.
function bend(out: Vec[], hairpin: Hairpin, from: number, to: number) {
  let sweep = to - from;
  if (hairpin.side === -1) sweep = ((sweep % TAU) + TAU) % TAU;
  else sweep = -((((-sweep) % TAU) + TAU) % TAU);
  const steps = Math.max(4, Math.ceil((Math.abs(sweep) * hairpin.r * hairpin.stretch) / 0.8));
  for (let i = 1; i <= steps; i++) out.push(onBend(hairpin, from + (sweep * i) / steps));
}

// A leg from one bend to the next, close to straight, as the road is: bowed out by `bow` in the middle, and pushed
// `wave` either way along its halves, where it winds round a rib or into a hollow. It leaves and reaches each bend
// straight, so there is no corner where it meets one.
function leg(out: Vec[], from: Vec, to: Vec, bow: number, wave = 0) {
  const [dx, dy] = normalize(sub(to, from));
  const steps = Math.max(2, Math.ceil(length(sub(to, from)) / 0.8));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const off = bow * Math.sin(Math.PI * t) ** 2 + wave * Math.sin(Math.PI * t) * Math.sin(2 * Math.PI * t);
    out.push(add(add(from, scale(sub(to, from), t)), scale([-dy, dx], off)));
  }
}

function buildRoad(): Vec[] {
  const rand = random(1820);
  const start: Vec = [548, 1036];
  const out: Vec[] = [start];
  const first = HAIRPINS[0]!;
  const firstEntry = onBend(first, Math.PI / 2);
  cubic(out, start, [520, 950], [firstEntry[0] + 220, firstEntry[1] + 8], firstEntry);
  let arrive = Math.PI / 2;
  HAIRPINS.forEach((hairpin, index) => {
    const next = HAIRPINS[index + 1];
    if (next) {
      const [leave, reach] = legBetween(hairpin, next);
      bend(out, hairpin, arrive, leave);
      const from = onBend(hairpin, leave);
      const to = onBend(next, reach);
      // The long straight through the valley bows either way. The legs of the ladder follow the contours of the
      // headwall, which is hollowed out like a bowl, so seen from below most of them sag in the middle, some hardly
      // at all; and some wind round a rib on the way.
      const span = length(sub(to, from));
      const sag = Math.sign(to[0] - from[0]) * span;
      if (index === 0) leg(out, from, to, (rand() - 0.5) * span * 0.05);
      else leg(out, from, to, sag * (rand() * 0.04 - 0.005), rand() < 0.35 ? (rand() - 0.5) * span * 0.032 : 0);
      arrive = reach;
    } else {
      // The last stretch, up into the saddle and over the pass.
      const leave = tangent(hairpin, PASS, true);
      bend(out, hairpin, arrive, leave);
      leg(out, onBend(hairpin, leave), PASS, 0);
    }
  });
  return resample(soften(out, 4));
}

// The line with each point moved towards its neighbours, `times` over: it takes the corner out of where a bowed leg
// meets its bend, too small to change the bend.
function soften(points: Vec[], times: number): Vec[] {
  let line = points;
  for (let k = 0; k < times; k++) {
    line = line.map((point, i) => {
      if (i === 0 || i === line.length - 1) return point;
      const [a, b] = [line[i - 1]!, line[i + 1]!];
      return [(a[0] + 2 * point[0] + b[0]) / 4, (a[1] + 2 * point[1] + b[1]) / 4];
    });
  }
  return line;
}

export const ROAD = buildRoad();
export const ROAD_LENGTH = polylineLength(ROAD);

// How sharply the road turns at each point, smoothed over `reach` points either side.
function turning(points: Vec[], reach: number): number[] {
  const turn = points.map((point, i) => {
    const previous = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;
    const a = Math.atan2(point[1] - previous[1], point[0] - previous[0]);
    const b = Math.atan2(next[1] - point[1], next[0] - point[0]);
    return Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) / STEP;
  });
  return turn.map((_, i) => {
    let sum = 0;
    for (let k = -reach; k <= reach; k++) sum += turn[Math.min(turn.length - 1, Math.max(0, i + k))]!;
    return sum / (reach * 2 + 1);
  });
}

// How far each point of the road is into a hairpin, from 0 on the straight to 1 at its apex.
// Measured against the road's own width, so a hairpin up by the pass counts as much as one at the foot of the ladder.
const ROAD_BENDING = turning(ROAD, 5).map((value, i) => smoothstep(0.18, 0.45, value * roadWidth(ROAD[i]![1])));
// The road's half-width at each point. Hairpins are built out wider than the legs, the way the real ones are, so a
// bus can get round.
const ROAD_WIDTHS = ROAD.map((point, i) => roadWidth(point[1]) * (1 + 0.16 * ROAD_BENDING[i]!));
const widthAt = (distance: number) => ROAD_WIDTHS[Math.min(ROAD_WIDTHS.length - 1, Math.max(0, Math.round(distance / STEP)))]!;

// The point on the road nearest to `target`, its direction of travel uphill, and how far up the road it is.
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
  return { ...along(ROAD, best * STEP), distance: best * STEP };
}

// ---------- the strokes ----------

const PALETTE = {
  pencil: hex('#55555c'),
  sky: ['#86c6e8', '#90cdeb', '#7dbfe4', '#99d2ed'].map(hex),
  skyStreaks: ['#d8eef9', '#b7e0f3', '#eef8fc'].map(hex),
  snow: hex('#f4f3ee'),
  snowStreak: hex('#cfdbe6'),
  snowShade: hex('#a7b7ca'),
  snowShadeStreak: hex('#d9e3ed'),
  rockLit: hex('#c5c8c8'),
  rockLitStreak: hex('#ecebe6'),
  rockShade: hex('#8794a2'),
  rockShadeStreak: hex('#b1bdc9'),
  greens: ['#78b644', '#71af40', '#7fbd49', '#6aa93d', '#74b342'].map(hex),
  greenStreaks: ['#b4d34f', '#a3c94b', '#5e9c38'].map(hex),
  light: hex('#9fcb52'),
  lightStreak: hex('#d7e36a'),
  shade: hex('#4f8f39'),
  shadeStreak: hex('#3f7d33'),
  greys: ['#b2b8bd', '#a5acb2', '#bfc3c4', '#9aa2a9'].map(hex),
  greyStreaks: ['#dde2e5', '#8a9299', '#c9c3b8'].map(hex),
  road: hex('#4f5053'),
  roadStreak: hex('#6d6e70'),
  stone: hex('#aaa192'),
  stoneStreak: hex('#857d70'),
  wall: hex('#e6e3da'),
  wallCap: hex('#c8c0b2'),
  gravel: hex('#99948b'),
  gravelStreak: hex('#b8b3a9'),
} as const;

const pick = <T>(rand: () => number, items: readonly T[]) => items[Math.floor(rand() * items.length)]!;

// A line `span` long through `center` that runs the way `heading` says at every point on it, the way a knife is drawn
// along the lie of the land in one long pull rather than laid down in short dabs. Half is traced back from the centre
// and half on, and it bends away by `drift` radians more with every millimetre, so no two strokes run quite parallel.
// Where the land would turn it by more than `turn` from the way it set off, round the foot of a summit, it stops:
// the hand lifts the knife there rather than drag it round the corner.
function trace(center: Vec, heading: (point: Vec) => number, span: number, drift = 0, turn = Infinity): Vec[] {
  const start = heading(center);
  const half = Math.max(1, Math.round(span / 2 / STEP));
  const walk = (direction: 1 | -1) => {
    const out: Vec[] = [];
    let point = center;
    for (let i = 1; i <= half; i++) {
      const angle = heading(point) + drift * i * STEP * direction;
      if (Math.abs(Math.atan2(Math.sin(angle - start), Math.cos(angle - start))) > turn) break;
      point = add(point, scale([Math.cos(angle), Math.sin(angle)], STEP * direction));
      out.push(point);
    }
    return out;
  };
  return [...walk(-1).reverse(), center, ...walk(1)];
}

// A knife stroke's width along its length: it swells as the blade flattens onto the canvas, then narrows as it lifts.
// Along a long stroke it breathes a little, as the pressure on the blade comes and goes.
function taper(rand: () => number, count: number, width: number): number[] {
  const narrowing = 0.1 + rand() * 0.18;
  const [phase, flutter] = [rand() * 6, rand() * 6];
  const landing = Math.min(110, count * STEP * 0.4);
  return Array.from({ length: count }, (_, i) => {
    const t = i / Math.max(1, count - 1);
    const s = i * STEP;
    return width * (0.88 + 0.12 * Math.sin((Math.PI / 2) * Math.min(1, s / landing))) * (1 - narrowing * t ** 1.6) * (1 + 0.05 * Math.sin(s / 75 + phase) + 0.025 * Math.sin(s / 26 + flutter));
  });
}

type Zone = 'sky' | 'summit' | 'scree' | 'meadow';

// Where the summits' rock and snow give way to scree.
const summitFoot = (x: number) => Math.min(skyline(x) + 135, 380);

// Where the scree gives way to grass, which reaches higher on the right, where the slope gets the sun for longer.
const grassLine = (x: number) => 490 - 0.12 * x + 26 * Math.sin(x / 70) + 14 * Math.sin(x / 23);

// Sky above the skyline; then rock and snow, scree below that, and grass from there down.
function zone([x, y]: Vec): Zone {
  if (y < skyline(x)) return 'sky';
  if (y < summitFoot(x)) return 'summit';
  if (y < grassLine(x)) return 'scree';
  return 'meadow';
}

// The summits are lit from the left: snow on the faces towards the light, blue-grey on the faces away from it, and
// bare rock lower down towards the pass.
function summitColors([x, y]: Vec): [RGB, RGB] {
  const lit = x < SKYLINE[SUMMITS[0]!]![0] || (x > PASS[0] && x < SKYLINE[SUMMITS[1]!]![0]);
  if (lit) return y < 285 ? [PALETTE.snow, PALETTE.snowStreak] : [PALETTE.rockLit, PALETTE.rockLitStreak];
  return y < 255 ? [PALETTE.snowShade, PALETTE.snowShadeStreak] : [PALETTE.rockShade, PALETTE.rockShadeStreak];
}

// A curve across the canvas, averaged over `reach` either side, for the lie of the land, which shouldn't jump about
// with every nick in the edge it follows. Sampled once, from well off the canvas on one side to well off it on the
// other.
function smoothed(curve: (x: number) => number, reach: number): (x: number) => number {
  const [from, step, count] = [-400, 4, 401];
  const raw = Array.from({ length: count }, (_, i) => curve(from + i * step));
  const k = Math.round(reach / step);
  const table = raw.map((_, i) => {
    const near = raw.slice(Math.max(0, i - k), i + k + 1);
    return near.reduce((sum, value) => sum + value, 0) / near.length;
  });
  return (x) => {
    const t = Math.min(count - 1.001, Math.max(0, (x - from) / step));
    const i = Math.floor(t);
    return lerp(table[i]!, table[i + 1]!, t - i);
  };
}

// The edges the slope is painted between, from the top down: the skyline, the foot of the summits, the grass line,
// and the bottom of the bowl below the canvas. The headwall is hollowed out like a bowl, so seen from below its
// contours sag in the middle and rise towards either side, as the legs of the road do.
const EDGES = [smoothed(skyline, 30), smoothed(summitFoot, 60), smoothed(grassLine, 72), (x: number) => 1070 - 80 * ((x - 440) / 440) ** 2];

// How far down the canvas each edge is above `x`, each kept below the one above it.
function edgesAt(x: number): number[] {
  const out: number[] = [];
  for (const edge of EDGES) out.push(Math.max(edge(x), (out[out.length - 1] ?? -Infinity) + 1));
  return out;
}

// Which way the land lies at a point: the way its contour runs, as an angle. Each contour keeps the same share of the
// way down between the two edges either side of it all across the canvas, so the contours follow the edges, turn from
// one into the next, and never run into either. It is the way the knife is drawn across the slope.
function lie([x, y]: Vec): number {
  const [left, right] = [edgesAt(x - 3), edgesAt(x + 3)];
  const here = left.map((edge, i) => (edge + right[i]!) / 2);
  let band = 0;
  while (band < here.length - 2 && y > here[band + 1]!) band++;
  const share = clamp01((y - here[band]!) / (here[band + 1]! - here[band]!));
  const slope = (edge: number) => (right[edge]! - left[edge]!) / 6;
  return Math.atan(lerp(slope(band), slope(band + 1), share));
}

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

// The longest part of a line that stays clear below `edge` across the stroke's whole width: below the skyline, so the
// mountain keeps a clean edge against the sky, or below the snow, so scree doesn't cover it. Empty if too little of
// it does.
function below(edge: (x: number) => number, points: Vec[], width: number, margin = 1.05): Vec[] {
  const clear = ([x, y]: Vec) => y > Math.max(edge(x - width), edge(x), edge(x + width)) + width * margin;
  let best: [number, number] = [0, -1];
  let start = -1;
  points.forEach((point, index) => {
    if (!clear(point)) start = -1;
    else {
      if (start < 0) start = index;
      if (index - start > best[1] - best[0]) best = [start, index];
    }
  });
  return best[1] - best[0] >= 8 ? points.slice(best[0], best[1] + 1) : [];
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

// Which cells of the canvas, 10 mm square, still need paint, so no primer is left showing. Only cells `wanted` count.
function coverage(wanted: (cell: Vec) => boolean) {
  const size = 10;
  const columns = CANVAS.width / size;
  const rows = CANVAS.height / size;
  const covered = new Uint8Array(columns * rows);
  const center = (row: number, column: number): Vec => [(column + 0.5) * size, (row + 0.5) * size];
  let left = covered.length;
  const cover = (index: number) => {
    if (!covered[index]) left--;
    covered[index] = 1;
  };
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) if (!wanted(center(row, column))) cover(row * columns + column);
  return {
    add({ points, widths }: Draft) {
      // The paint starts where the knife lands and stops where it lifts, so nothing beyond either end counts.
      const [first, second, before, last] = [points[0]!, points[1]!, points[points.length - 2]!, points[points.length - 1]!];
      const between = (x: number, y: number) =>
        (x - first[0]) * (second[0] - first[0]) + (y - first[1]) * (second[1] - first[1]) >= 0 && (x - last[0]) * (last[0] - before[0]) + (y - last[1]) * (last[1] - before[1]) <= 0;
      for (let i = 0; i < points.length; i = i === points.length - 1 ? i + 1 : Math.min(i + 3, points.length - 1)) {
        const [px, py] = points[i]!;
        // Short of the full width: the edges are torn, and a bare sliver between strokes would show.
        const reach = widths[i]! * 0.75;
        for (let row = Math.max(0, Math.floor((py - reach) / size)); row <= Math.min(rows - 1, Math.floor((py + reach) / size)); row++) {
          for (let column = Math.max(0, Math.floor((px - reach) / size)); column <= Math.min(columns - 1, Math.floor((px + reach) / size)); column++) {
            const [x, y] = center(row, column);
            if (Math.hypot(x - px, y - py) <= reach && between(x, y)) cover(row * columns + column);
          }
        }
      }
    },
    isBare([x, y]: Vec) {
      return !covered[Math.floor(y / size) * columns + Math.floor(x / size)];
    },
    // Gives up on a cell nothing could be fitted over.
    skip([x, y]: Vec) {
      cover(Math.floor(y / size) * columns + Math.floor(x / size));
    },
    // Any one of the bare cells, if there are any: a long stroke centred on the first one from the top left would
    // mostly hang off the canvas.
    bare(rand: () => number): Vec | null {
      if (left === 0) return null;
      let skipped = Math.floor(rand() * left);
      const index = covered.findIndex((done) => !done && skipped-- === 0);
      return center(Math.floor(index / columns), index % columns);
    },
  };
}

// The skyline, cut in with the knife pulled down each flank from the summit, so the top edge of the stroke is the
// edge of the mountain.
function ridges(rand: () => number): Draft[] {
  const width = 34;
  const flanks: [number, number][] = [
    [SUMMITS[0]!, 0],
    [SUMMITS[0]!, 11],
    [SUMMITS[1]!, 11],
    [SUMMITS[1]!, SKYLINE.length - 1],
  ];
  return flanks.flatMap(([from, to]) => {
    const step = to > from ? 1 : -1;
    const line: Vec[] = [];
    for (let i = from; i !== to + step; i += step) line.push(SKYLINE[i]!);
    // A little past the summit, so the two flanks overlap into a point.
    line.unshift(add(line[0]!, scale(normalize(sub(line[0]!, line[1]!)), width * 0.5)));
    // Rounded a little at every corner of the skyline, where the stroke's edge would otherwise fold over itself and
    // leave a seam across it.
    const points = soften(resample(line), 12);
    // Down from the skyline into the mountain by nearly the stroke's half-width.
    const inside = points.map((point, index) => {
      const [dx, dy] = normalize(sub(points[Math.min(points.length - 1, index + 1)]!, points[Math.max(0, index - 1)]!));
      const normal: Vec = dx >= 0 ? [-dy, dx] : [dy, -dx];
      return add(point, scale(normal, width * 0.92));
    });
    // In one pull down the flank, or two on a long one.
    const parts = Math.max(1, Math.round(polylineLength(inside) / 420));
    const each = Math.ceil(inside.length / parts);
    return Array.from({ length: parts }, (_, part) => {
      const piece = inside.slice(Math.max(0, part * each - 6), Math.min(inside.length, (part + 1) * each));
      const [color, streak] = summitColors(middleOf({ points: piece } as Draft));
      return knife(rand, piece, width, color, streak, { thickness: 3.8, lump: 1.4, rag: 1.2 });
    });
  });
}

function landscape(rand: () => number) {
  // ----- the sky: long strokes across it, row by row from the top -----
  const sky: Draft[] = [];
  const skyCover = coverage(([x, y]) => y < skyline(x));
  // Nearly level, with a long, slow swell through it.
  const swell = rand() * TAU;
  const wind = ([x, y]: Vec) => 0.05 * Math.sin(x / 240 + y / 70 + swell);
  const skyStroke = (center: Vec) => {
    const line = trace(center, wind, 560 + rand() * 360, (rand() - 0.5) * 0.0005);
    sky.push(knife(rand, rand() < 0.5 ? line : line.reverse(), 30 + rand() * 9, pick(rand, PALETTE.sky), pick(rand, PALETTE.skyStreaks), { lump: 0.5 + rand() * 0.6 }));
    skyCover.add(sky[sky.length - 1]!);
  };
  for (let y = 14; y < 340; y += 46 + rand() * 8) {
    for (let x = rand() * 300; x < 860; x += 520 + rand() * 180) {
      const center: Vec = [x, y + (rand() - 0.5) * 8];
      if (center[1] < skyline(center[0]) + 20) skyStroke(center);
    }
  }
  for (let gap = skyCover.bare(rand), guard = 0; gap && guard < 120; gap = skyCover.bare(rand), guard++) skyStroke(gap);

  // ----- the mountain: summits, scree and meadows, each stroke kept below the skyline -----
  const summit: Draft[] = [];
  const scree: Draft[] = [];
  const meadow: Draft[] = [];
  const ground = coverage(([x, y]) => y >= skyline(x));
  const ridge = ridges(rand);
  ridge.forEach(ground.add);

  // Every stroke on the mountain is a long pull along the lie of the land, the knife loaded once and drawn across the
  // slope until it runs out or the land turns.
  const stroke = (center: Vec, area = zone(center)) => {
    // Further up the slope, smaller strokes.
    const size = Math.max(0.55, perspective(center[1]));
    const drift = (rand() - 0.5) * 0.0012;
    let line: Vec[];
    let width: number;
    let colors: [RGB, RGB];
    let into: Draft[];
    if (area === 'summit' || area === 'sky') {
      // Down each flank, alongside the ridge, and only as wide as there is room for below the skyline.
      const room = (center[1] - Math.max(skyline(center[0] - 40), skyline(center[0]), skyline(center[0] + 40))) / 1.1;
      width = Math.min(26 + rand() * 12, room);
      if (width < 10) return false;
      line = trace(center, lie, 320 + rand() * 260, drift, 0.6);
      colors = summitColors(center);
      into = summit;
    } else if (area === 'scree') {
      // Scree lies in long slabs across the slope, following the foot of the summits, some slanting down it.
      const across = Math.max(0.78, size);
      const slant = rand() < 0.3 ? Math.sign(center[0] - PASS[0] || 1) * (0.25 + rand() * 0.25) : 0;
      width = (34 + rand() * 14) * across;
      line = below(summitFoot, trace(center, (point) => lie(point) + slant, (440 + rand() * 320) * across, drift, 0.8), width, 0.4);
      colors = [pick(rand, PALETTE.greys), pick(rand, PALETTE.greyStreaks)];
      into = scree;
    } else {
      // The grass in long ribbons along the contours, each overlapping the one above it.
      width = (30 + rand() * 16) * size;
      line = below(EDGES[2]!, trace(center, lie, (600 + rand() * 420) * Math.max(0.7, size), drift, 0.9), width, 0.25);
      colors = [pick(rand, PALETTE.greens), pick(rand, PALETTE.greenStreaks)];
      into = meadow;
    }
    const kept = below(skyline, line, width);
    if (kept.length === 0) return false;
    const draft = knife(rand, rand() < 0.5 ? kept : kept.reverse(), width, ...colors);
    into.push(draft);
    ground.add(draft);
    return true;
  };

  // Well spread first, then into whatever gaps are left. A stroke is long along the contour and narrow across it, so
  // two keep further apart along it than across it.
  const centers: Vec[] = [];
  for (let tries = 0; tries < 4000 && centers.length < 44; tries++) {
    const center: Vec = [-20 + rand() * 840, rand() * 1040];
    if (zone(center) === 'sky') continue;
    const size = Math.max(0.55, perspective(center[1]));
    const angle = lie(center);
    const [along, across] = [260 * size, 70 * size];
    const clear = centers.every((other) => {
      const [dx, dy] = sub(other, center);
      return ((dx * Math.cos(angle) + dy * Math.sin(angle)) / along) ** 2 + ((dy * Math.cos(angle) - dx * Math.sin(angle)) / across) ** 2 > 1;
    });
    if (clear) centers.push(center);
  }
  centers.forEach((center) => stroke(center));
  // Just under the snow or the scree, a stroke kept clear of the edge can come out short of the gap. The zone above is
  // allowed over the edge, the way scree spills into the grass, so one of its strokes covers it instead.
  const above: Partial<Record<Zone, Zone>> = { meadow: 'scree', scree: 'summit' };
  for (let gap = ground.bare(rand), guard = 0; gap && guard < 400; gap = ground.bare(rand), guard++) {
    const covers = (area: Zone) => stroke(gap, area) && !ground.isBare(gap);
    const area = zone(gap);
    const higher = above[area];
    // Close under the skyline, the ridge's own strokes cover what nothing else can fit into.
    if (!covers(area) && !(higher && covers(higher))) ground.skip(gap);
  }

  // Far to near, the way a landscape is painted: each stroke overlaps the ones further up the slope.
  const highest = (a: Draft, b: Draft) => middleOf(a)[1] - middleOf(b)[1];
  sky.sort(highest);
  summit.sort(highest);
  scree.sort(highest);
  meadow.sort(highest);

  // Light and shade over the grass, in long ribbons along the contours: two broad bands of light low down on either
  // side, then narrower strokes between the bends.
  const accents: Draft[] = [];
  const accent = (center: Vec, span: number, width: number, dark: boolean, extra: Partial<Draft> = {}) => {
    const size = perspective(center[1]);
    const line = below(EDGES[2]!, trace(center, lie, span * size, (rand() - 0.5) * 0.001, 0.9), width * size, 0.25);
    if (line.length === 0) return;
    accents.push(
      knife(rand, rand() < 0.5 ? line : line.reverse(), width * size, dark ? PALETTE.shade : PALETTE.light, dark ? PALETTE.shadeStreak : PALETTE.lightStreak, {
        thickness: 3.4 + rand(),
        streakAmount: 0.6,
        ...extra,
      }),
    );
  };
  accent([150 + rand() * 60, 900 + rand() * 40], 640 + rand() * 160, 34, false, { streakAmount: 0.8, thickness: 4 });
  accent([600 + rand() * 80, 760 + rand() * 50], 560 + rand() * 160, 30, false, { streakAmount: 0.7, thickness: 3.8 });
  for (let i = 0; i < 7; i++) {
    let center: Vec;
    do center = [60 + rand() * 680, 520 + rand() * 480];
    while (zone(center) !== 'meadow');
    accent(center, 320 + rand() * 360, 14 + rand() * 12, i % 3 === 2);
  }

  return { sky, summits: [...summit, ...ridge], slopes: [...scree, ...meadow, ...accents] };
}

// How thick the asphalt goes on, in millimetres.
const ROAD_THICKNESS = 11;

// How far the paver drives on over the pass, so the roller behind it goes out of sight behind the skyline too.
const RUN_OUT = 90;

// The road in one go, laid by a paver driving in from below the canvas and up over the pass. Its screed leaves
// straighter edges and a smoother top than a brush would, and it slows down for the bends.
function paving(rand: () => number): Draft {
  const end = ROAD[ROAD.length - 1]!;
  const heading = normalize(sub(end, ROAD[ROAD.length - 2]!));
  const points = [...ROAD, ...Array.from({ length: Math.ceil(RUN_OUT / STEP) }, (_, i) => add(end, scale(heading, (i + 1) * STEP)))];
  const phase = rand() * 6;
  const widths = points.map((_, i) => widthAt(i * STEP) * (1 + 0.02 * Math.sin(i * STEP * 0.013 + phase)));
  // How sharply the road turns, smoothed so the machine brakes before a bend and speeds up after it.
  const smooth = turning(points, 10);
  const timing = [0];
  for (let i = 1; i < points.length; i++) timing.push(timing[i - 1]! + 1 + 18 * smooth[i]!);
  const total = timing[timing.length - 1]!;
  return {
    tool: 'paver',
    points,
    width: ROAD_WIDTH,
    widths,
    timing: timing.map((value) => value / total),
    // Just short of the skyline, so the end of the road doesn't stick up into the sky.
    paintLength: ROAD_LENGTH - 6,
    color: PALETTE.road,
    streak: PALETTE.roadStreak,
    streakAmount: 0.4,
    // Thicker than the grass, and covering it almost entirely, so the road stands up off the slope on its walls.
    thickness: ROAD_THICKNESS,
    // A flat top, cut off square at the sides by the screed.
    shoulder: 0.7,
    rag: 0.3,
    lip: 0.2,
    cover: 0.92,
    grain: 0.07,
    lump: 0.25,
    dry: 0,
    front: 0,
    pencil: false,
    seed: rand() * 100,
  };
}

// Where the 911 has pulled over: a lay-by on the near side of the first long straight, behind the rider, with the
// car's wheels towards the outer edge of the gravel.
const PULL_OVER = onRoad([262, 757]);
const LAY_BY_WIDTH = 7 * perspective(PULL_OVER.at[1]);
const LAY_BY_LENGTH = 96 * perspective(PULL_OVER.at[1]);
// How far the lay-by has widened `distance` up the road, from 0 at either end to 1 along its middle.
function layByShape(distance: number) {
  const t = (distance - PULL_OVER.distance) / LAY_BY_LENGTH + 0.5;
  return t < 0 || t > 1 ? 0 : ease(clamp01(t / 0.32)) * ease(clamp01((1 - t) / 0.32));
}
// Square to the road, towards the bottom of the canvas: the side of it nearer the viewer.
const nearSide = (angle: number): Vec => [-Math.sin(angle), Math.cos(angle)];
const NEAR_SIDE = nearSide(PULL_OVER.angle);
const besideRoad = (distance: number, offset: number) => {
  const { at, angle } = along(ROAD, distance);
  return add(at, scale(nearSide(angle), widthAt(distance) + offset));
};
const PARKED = besideRoad(PULL_OVER.distance, LAY_BY_WIDTH * 0.95);

// The lay-by in gravel, a short knife stroke along the edge of the road. It widens out of the verge and narrows back
// into it, so its inner edge keeps to the road all the way.
function layBy(rand: () => number): Draft {
  const count = Math.round(LAY_BY_LENGTH / STEP);
  const distances = Array.from({ length: count }, (_, i) => PULL_OVER.distance + (i - (count - 1) / 2) * STEP);
  const widths = distances.map((distance) => LAY_BY_WIDTH * (0.15 + 0.85 * layByShape(distance)));
  const points = distances.map((distance, i) => besideRoad(distance, widths[i]! * 0.45));
  return knife(rand, points, LAY_BY_WIDTH, PALETTE.gravel, PALETTE.gravelStreak, { widths, streakAmount: 0.55, thickness: 2.3, lump: 0.3, lip: 0.25, rag: 0.5, grain: 0.08 });
}

// ---------- the walls under the road ----------

// The road is held up off the slope on stone walls, as the real one is, and from below the faces of those walls show
// under every edge on the valley side: under each straight, and round the outside of a bend as it comes towards the
// viewer. A face hangs straight down the canvas from the edge, this tall at the bottom of the canvas and smaller up
// the slope, and narrows to nothing where the edge turns side-on.
const FACE_HEIGHT = 13;
// How far the top of a face reaches in under the road, so the asphalt laid over it leaves no gap.
const TUCK = 1.4;

interface Face {
  points: Vec[];
  widths: number[];
  stones: number;
}

// A line with its points STEP apart, as `resample` makes it, carrying a value along with each point.
function resampleCarrying(points: Vec[], values: number[]): { points: Vec[]; values: number[] } {
  const out: Vec[] = [points[0]!];
  const carried: number[] = [values[0]!];
  let left = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const segment = length(sub(b, a));
    let at = STEP - left;
    while (at <= segment) {
      out.push(add(a, scale(sub(b, a), at / segment)));
      carried.push(lerp(values[i - 1]!, values[i]!, at / segment));
      at += STEP;
    }
    left = segment - (at - STEP);
  }
  return { points: out, values: carried };
}

// The faces, and the lines of the parapets round the outside of each hairpin, which carry on past where its face
// turns out of sight.
function buildWalls(): { faces: Face[]; parapets: Vec[][] } {
  const faces: Face[] = [];
  const parapets: Vec[][] = [];
  for (const side of [1, -1] as const) {
    // The road's edge on this side, out round the lay-by on the near side, where the wall holds up the gravel too,
    // and how far up the road each point of it is.
    const { points: edge, values: distances } = resampleCarrying(
      ROAD.map((point, i) => {
        const [tx, ty] = normalize(sub(ROAD[Math.min(ROAD.length - 1, i + 1)]!, ROAD[Math.max(0, i - 1)]!));
        const out = ROAD_WIDTHS[i]! + (side === 1 ? LAY_BY_WIDTH * 1.3 * layByShape(i * STEP) : 0);
        return add(point, scale([-ty * side, tx * side], out));
      }),
      ROAD.map((_, i) => i * STEP),
    );
    const at = (i: number) => edge[Math.min(edge.length - 1, Math.max(0, i))]!;
    const tangent = (i: number) => normalize(sub(at(i + 1), at(i - 1)));
    let face: { points: Vec[]; widths: number[] } = { points: [], widths: [] };
    let parapet: Vec[] = [];
    const endFace = () => {
      if (face.points.length >= 8) {
        const middle = face.points[Math.floor(face.points.length / 2)]!;
        faces.push({ ...face, stones: FACE_HEIGHT * perspective(middle[1]) * 0.3 });
      }
      face = { points: [], widths: [] };
    };
    const endParapet = () => {
      if (parapet.length >= 8) parapets.push(parapet);
      parapet = [];
    };
    edge.forEach((point, i) => {
      const [tx, ty] = tangent(i);
      const distance = distances[i]!;
      const bending = ROAD_BENDING[Math.min(ROAD_BENDING.length - 1, Math.round(distance / STEP))]!;
      // Not over the pass, where the road goes out of sight, nor far off the canvas.
      const shown = point[1] > skyline(point[0]) + 14 && point[0] > -20 && point[0] < CANVAS.width + 20 && point[1] < CANVAS.height + 20;
      // How squarely the edge faces down the canvas, towards the viewer: on this side, as much as the road runs across.
      const facing = tx * side;
      const size = perspective(point[1]);
      // Tallest under each hairpin, which is built out from the slope on its wall, and lower and uneven along the
      // legs, where the road is partly cut into the slope.
      const uneven = 0.78 + 0.22 * Math.sin(distance * 0.021 + side) + 0.12 * Math.sin(distance * 0.067 + 2 * side);
      const height = FACE_HEIGHT * size * smoothstep(0.25, 0.7, facing) * lerp(uneven * 0.62, 1.15, bending);
      if (shown && height >= 0.4) {
        const tuck = TUCK * size;
        face.points.push(add(point, [0, (height - tuck) / 2]));
        face.widths.push((height + tuck) / 2);
      } else endFace();
      // The outside of a hairpin, where the road turns away from this edge.
      const [bx, by] = sub(tangent(i + 3), tangent(i - 3));
      const outside = (-bx * ty + by * tx) * side < -0.02;
      if (shown && outside && bending > 0.2 && facing > -0.6) parapet.push(point);
      else endParapet();
    });
    endFace();
    endParapet();
  }
  // Up the road, the way the walls would be built.
  const upTheRoad = (line: Vec[]) => onRoad(line[0]!).distance;
  faces.sort((a, b) => upTheRoad(a.points) - upTheRoad(b.points));
  parapets.sort((a, b) => upTheRoad(a) - upTheRoad(b));
  return { faces, parapets };
}

const { faces: FACES, parapets: PARAPETS } = buildWalls();

// Each face in stone, with a fine brush. The stones in it are its own, not the painting's, so adding the walls leaves
// every other stroke of a painting where it was.
function wallFaces(): Draft[] {
  const rand = random(1830);
  return FACES.map(({ points, widths, stones }) => ({
    tool: 'liner',
    points,
    width: Math.max(...widths),
    widths,
    stones,
    color: PALETTE.stone,
    streak: PALETTE.stoneStreak,
    streakAmount: 0.5,
    // As thick as the road where it holds it up: the paver's load runs thinner towards the pass.
    thickness: ROAD_THICKNESS * lerp(1.12, 0.8, onRoad(points[Math.floor(points.length / 2)]!).distance / ROAD_LENGTH),
    rag: 0.35,
    lip: 0.1,
    cover: 0.9,
    grain: 0.05,
    lump: 0.15,
    dry: 0,
    front: 0,
    pencil: false,
    seed: rand() * 100,
  }));
}

// A low parapet round the outside of each hairpin, standing a little proud of the road, in stone blocks with every
// other one whitewashed. It narrows in at either end, where the brush lands and lifts.
function parapets(): Draft[] {
  const rand = random(1840);
  return PARAPETS.map((points) => {
    const middle = points[Math.floor(points.length / 2)]!;
    const last = points.length - 1;
    const widths = points.map((point, i) => {
      const size = perspective(point[1]);
      const ends = Math.min(1, (i * STEP) / (12 * size), ((last - i) * STEP) / (12 * size));
      return 1.5 * size * (0.35 + 0.65 * ease(ends));
    });
    return {
      tool: 'liner',
      points,
      width: Math.max(...widths),
      widths,
      blocks: 3.6 * perspective(middle[1]),
      color: PALETTE.wall,
      streak: PALETTE.wallCap,
      streakAmount: 0.15,
      thickness: 4.5,
      rag: 0.5,
      lip: 0.2,
      cover: 0.3,
      grain: 0.25,
      lump: 0.6,
      dry: 0,
      front: 0.1,
      pencil: false,
      seed: rand() * 100,
    };
  });
}

function sketch(rand: () => number, line: Vec[]): Draft {
  // A hand doesn't follow a line exactly: let the pencil wander a little either side of it.
  const phases = [rand() * 6, rand() * 6, rand() * 6];
  const points = line.map((point, index) => {
    const s = index * STEP;
    const next = line[Math.min(index + 1, line.length - 1)]!;
    const previous = line[Math.max(index - 1, 0)]!;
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
// The 911 stands in the lay-by, its wheels on the gravel, facing up the road.
const CAR_SCALE = perspective(PARKED[1]);
const CAR = add(PARKED, scale(NEAR_SIDE, -CAR_STANDS * CAR_SCALE));
// Each figure is drawn to the scale of the slope where it is, and the view goes in as far as it takes to make it
// out. The rider travels uphill, seen from above, mostly bike: two thin lines either side of a back. The 911 is seen
// from the side, so the bike on its roof stands up, and the hotels at the top of the pass stand upright on the
// skyline.
const MINIATURES: { sprite: Sprite; at: Vec; angle: number; scale: number; zoom: number }[] = [
  { sprite: 'cyclist', at: CYCLIST.at, angle: CYCLIST.angle, scale: perspective(CYCLIST.at[1]), zoom: 6.5 },
  { sprite: 'car', at: CAR, angle: PULL_OVER.angle, scale: CAR_SCALE, zoom: 8 },
  { sprite: 'pass', at: [PASS[0], PASS[1] - 2], angle: 0, scale: 1, zoom: 4.2 },
];

// When a part of the painting goes on.
interface Slot {
  start: number;
  end: number;
}

// How long the knife takes over the sky, the summits and the slopes, in seconds. Each painting has its own number of
// strokes, and they share this time out between them, so the clock is the same whichever painting is on the easel.
const KNIFE_TIME = { sky: 3.7, summits: 3.5, slopes: 9.3 } as const;
// How long the brush takes over the faces of the walls under the road, and over the parapets round the hairpins.
const WALL_TIME = { faces: 3.2, parapets: 2.6 } as const;

// The clock: the steps, where the view goes, and a slot for each part of the painting. It doesn't depend on the
// strokes, so the page knows it before a painting is composed.
function schedule() {
  const steps: Step[] = [];
  const views: { at: number; view: View }[] = [];
  const whole: View = { x: CANVAS.width / 2, y: CANVAS.height / 2, zoom: 1 };
  let clock = 0.9;

  const slot = (duration: number, gap = 0): Slot => {
    const taken = { start: clock, end: clock + duration };
    clock += duration + gap;
    return taken;
  };
  // Strokes one after the other in `seconds`, each in time with its length.
  const inTurn = (lengths: number[], seconds: number, each = 0.08, gap = 0.04) => {
    const speed = lengths.reduce((sum, value) => sum + value, 0) / (seconds - lengths.length * each - (lengths.length - 1) * gap);
    return lengths.map((value, index) => slot(each + value / speed, index === lengths.length - 1 ? 0 : gap));
  };
  // A pause while one tool is put down and the next picked up.
  const change = (seconds = 0.9) => {
    clock += seconds;
  };

  steps.push({ from: 0, title: 'Sketch', text: 'Pencil first: the skyline, with the pass in the saddle between two summits, then the road climbing up to it the way the north ramp climbs from Trafoi.' });
  const sketch = { skyline: slot(1.5, 0.3), road: slot(2.8) };
  change(0.8);

  steps.push({ from: clock - 0.4, title: 'Sky and summits', text: 'Long strokes of blue across the top, then the summits with a palette knife, drawn down each flank: snow where the light falls, blue-grey where it doesn’t, and the ridge cut in sharp against the sky.' });
  const sky = slot(KNIFE_TIME.sky);
  const summits = slot(KNIFE_TIME.summits);
  change(0.5);
  steps.push({ from: clock - 0.25, title: 'Scree and meadows', text: 'Grey scree below the summits, then green all the way down, each stroke one long pull of the knife along the lie of the land, laid on thick and left the way the knife leaves it, and narrower the further up the slope it is.' });
  const slopes = slot(KNIFE_TIME.slopes);
  change(0.9);

  steps.push({
    from: clock - 0.45,
    title: 'The road',
    text: 'Stone walls first, to hold the road up off the slope, tallest under the hairpins, which are built out from it. Then a tiny paver lays the asphalt on top of them in one go, in over the bottom edge, up the ladder of hairpins and over the pass, slowing for every bend, with a roller behind it. Gravel for a lay-by, and last a whitewashed parapet round the outside of every hairpin.',
  });
  const faces = inTurn(FACES.map((points) => polylineLength(points.points)), WALL_TIME.faces);
  change(0.9);
  const paving = slot(9.5);
  change(1.2);
  const gravel = slot(0.5);
  change(0.6);
  const parapets = inTurn(PARAPETS.map(polylineLength), WALL_TIME.parapets);
  change(0.6);

  steps.push({ from: clock - 0.3, title: 'Miniatures', text: 'Last, with the finest brush: a rider on the climb, a green 911 pulled over in the lay-by with a pink gravel bike on its roof, and the hotels at the top of the pass.' });
  views.push({ at: clock - 0.3, view: whole });
  const miniatures = MINIATURES.map(({ at, zoom }, index) => {
    const close: View = { x: at[0], y: at[1], zoom };
    clock += index === 0 ? 1.3 : 1.2;
    views.push({ at: clock - 0.15, view: close });
    const taken = slot(1.8);
    views.push({ at: clock + 0.3, view: close });
    return taken;
  });
  clock += 0.35;
  views.push({ at: clock + 1.9, view: whole });
  clock += 2.4;

  return { steps, views, duration: clock, slots: { sketch, sky, summits, slopes, faces, paving, parapets, gravel, miniatures } };
}

const SCHEDULE = schedule();
export const STEPS = SCHEDULE.steps;
export const DURATION = SCHEDULE.duration;
const VIEWS = SCHEDULE.views;
const SLOTS = SCHEDULE.slots;

// One painting of the pass, its strokes in the order they go on. The skyline, the road, the colours and the clock are
// the same in every painting; where each stroke goes, its size, and which of the colours on the palette it picks up
// come from `seed`, so each one is painted a little differently, the way a painter would paint the same pass twice.
export function compose(seed: number): Stroke[] {
  const rand = random(seed);
  const strokes: Stroke[] = [];
  const paint = (draft: Draft, { start, end }: Slot) => strokes.push({ ...draft, type: 'paint', length: polylineLength(draft.points), start, end });

  // Like a timelapse that speeds up once the idea is clear: the first strokes go on slowly, the rest quicker, all of
  // them in the slot's time.
  const knives = (drafts: Draft[], { start, end }: Slot, from: number, to: number) => {
    const times = drafts.map((draft, index) => {
      const pace = lerp(from, to, ease(index / Math.max(1, drafts.length - 1)));
      return { duration: (0.08 + polylineLength(draft.points) / 2300) * pace, gap: index === drafts.length - 1 ? 0 : 0.04 * pace };
    });
    const fit = (end - start) / times.reduce((sum, { duration, gap }) => sum + duration + gap, 0);
    let clock = start;
    drafts.forEach((draft, index) => {
      const { duration, gap } = times[index]!;
      paint(draft, { start: clock, end: clock + duration * fit });
      clock += (duration + gap) * fit;
    });
  };

  paint(sketch(rand, resample(SKYLINE.filter(([x]) => x > -30 && x < CANVAS.width + 30))), SLOTS.sketch.skyline);
  paint(sketch(rand, ROAD), SLOTS.sketch.road);

  const { sky, summits, slopes } = landscape(rand);
  knives(sky, SLOTS.sky, 0.9, 0.5);
  knives(summits, SLOTS.summits, 0.75, 0.45);
  knives(slopes, SLOTS.slopes, 0.8, 0.35);

  wallFaces().forEach((draft, index) => paint(draft, SLOTS.faces[index]!));
  paint(paving(rand), SLOTS.paving);
  paint(layBy(rand), SLOTS.gravel);
  parapets().forEach((draft, index) => paint(draft, SLOTS.parapets[index]!));

  MINIATURES.forEach(({ sprite, at, angle, scale }, index) => {
    strokes.push({ type: 'miniature', tool: 'detail', sprite, at, angle, scale, seed: rand() * 100, ...SLOTS.miniatures[index]! });
  });
  return strokes;
}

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
    const half = { car: 22, cyclist: 10, pass: 30 }[stroke.sprite] * stroke.scale;
    const sway = Math.sin(time * 31 + stroke.seed) * { car: 5, cyclist: 2.5, pass: 5 }[stroke.sprite] * stroke.scale;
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

// Seconds the hand takes to come in at the start and to leave at the end.
const ENTER = 0.7;

// Where the tool is at `time`, over a painting's strokes in the order they go on, the way `compose` returns them.
export function toolAt(strokes: Stroke[], time: number): ToolPose | null {
  const index = strokes.findLastIndex((stroke) => stroke.start <= time);
  const current = strokes[index];
  if (current && time < current.end) return { ...poseOn(current, time), lift: 0 };
  const next = strokes[index + 1];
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
