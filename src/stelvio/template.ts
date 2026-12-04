// One painting of the pass, made ready to paint again by hand on a real canvas: the lines to transfer before any
// paint, each stroke's outline and the way it goes, the order of work, and how much of each colour to mix. Everything
// is in the painting's own millimetres on its 80 × 100 cm canvas; a canvas of another size scales it by `scale`.
import { CANVAS, PALETTE, STEP, grassLine, litFace, skyline, snowLine, summitFoot, type PaintStroke, type Part, type RGB, type Stroke, type Vec } from './composition';

// Canvases of the painting's shape, 4 by 5, in the sizes they are sold in.
export const SIZES = [
  { name: '40 × 50 cm', scale: 0.5 },
  { name: '60 × 75 cm', scale: 0.75 },
  { name: '80 × 100 cm', scale: 1 },
  { name: '100 × 125 cm', scale: 1.25 },
] as const;

// ---------- the order of work ----------

export const PARTS: { part: Part; title: string; how: string }[] = [
  {
    part: 'sketch',
    title: 'Sketch',
    how: 'Transfer the guide lines in soft pencil or thinned grey paint: the skyline, where the snow, the scree and the grass begin, the road and its walls. Use the grid, the printed sheets, or a projector.',
  },
  {
    part: 'sky',
    title: 'Sky',
    how: 'Long pulls across with a big knife, row by row from the top. Pick up the blue with a little of the streak colour along one edge of the blade, unmixed, and the knife drags the two into bands.',
  },
  {
    part: 'summits',
    title: 'Summits',
    how: 'Down from each peak along the fall line: snow where the light falls, blue-grey where it doesn’t, bare rock lower down. The last strokes run along the skyline, so their top edge cuts the ridge sharp against the sky.',
  },
  {
    part: 'scree',
    title: 'Scree',
    how: 'Broad grey slabs across the slope, some slanting down it, from the top of the slope down, so each one overlaps the ones above it.',
  },
  {
    part: 'meadows',
    title: 'Meadows',
    how: 'Green along the contours, now and then straight down the slope, getting bigger towards the bottom of the canvas. Leave the paint the way the knife leaves it.',
  },
  {
    part: 'light',
    title: 'Light and shade',
    how: 'Two long sweeps of sunlit green down the sides, then a few shorter strokes of light and shade between the bends, over the meadows while they are still wet.',
  },
  {
    part: 'walls',
    title: 'Walls',
    how: 'The faces of the walls under the valley side of the road, hanging straight down from its edge. Build them up in modelling paste as thick as the road, press in courses of stones with the tip of a knife, and paint them stone once dry.',
  },
  {
    part: 'road',
    title: 'Road',
    how: 'From the bottom edge up the hairpins and over the pass, on top of the walls. Lay it in modelling paste a few millimetres at a time, letting each layer dry and smoothing the last with a straight blade as wide as the road, then paint it charcoal.',
  },
  {
    part: 'lay-by',
    title: 'Lay-by',
    how: 'One short stroke of gravel along the near edge of the road. Fine sand pressed into the wet paint gives it the grain of gravel.',
  },
  {
    part: 'parapets',
    title: 'Parapets',
    how: 'A thin line along the top of each wall with the edge of a small knife or a fine brush, and once it is dry, every other block whitewashed.',
  },
  {
    part: 'figures',
    title: 'Figures',
    how: 'Last, once everything is dry, with the finest brush: the rider on the climb, the 911 in the lay-by with the bike on its roof, and the hotels on the pass.',
  },
];

// ---------- the colours ----------

export interface Family {
  name: string;
  colours: readonly RGB[];
  streaks: readonly RGB[];
  // A starting point in heavy body acrylic, to be matched by eye against the swatches.
  mix: string;
}

export const FAMILIES: Family[] = [
  { name: 'Sky', colours: PALETTE.sky, streaks: PALETTE.skyStreaks, mix: 'Titanium white with cerulean blue, and a touch of phthalo blue for the deeper ones. The streaks are white with a hint of the same blue.' },
  { name: 'Snow', colours: [PALETTE.snow], streaks: [PALETTE.snowStreak], mix: 'Titanium white with a speck of yellow ochre. The streak is white with a little ultramarine and grey.' },
  { name: 'Snow in shade', colours: [PALETTE.snowShade], streaks: [PALETTE.snowShadeStreak], mix: 'White with ultramarine, greyed with a little burnt umber. The streak is the same, with more white.' },
  { name: 'Rock', colours: [PALETTE.rockLit], streaks: [PALETTE.rockLitStreak], mix: 'White with a little Payne’s grey and a touch of yellow ochre. The streak is nearly white.' },
  { name: 'Rock in shade', colours: [PALETTE.rockShade], streaks: [PALETTE.rockShadeStreak], mix: 'White, ultramarine and burnt umber, a step darker than the snow in shade.' },
  { name: 'Scree', colours: PALETTE.greys, streaks: PALETTE.greyStreaks, mix: 'White and Payne’s grey in a few strengths. Raw umber warms the beige streak.' },
  { name: 'Meadows', colours: PALETTE.greens, streaks: PALETTE.greenStreaks, mix: 'Permanent green light with lemon yellow and a little white. Sap green for the darker streak, more yellow for the lighter ones.' },
  { name: 'Sunlit grass', colours: [PALETTE.light], streaks: [PALETTE.lightStreak], mix: 'The meadow green with plenty of lemon yellow. The streak is nearly all yellow.' },
  { name: 'Grass in shade', colours: [PALETTE.shade], streaks: [PALETTE.shadeStreak], mix: 'Sap green with a touch of ultramarine.' },
  { name: 'Walls', colours: [PALETTE.stone], streaks: [PALETTE.stoneStreak], mix: 'White with raw umber and a little black, over the modelling paste. The darker streak picks out the stones.' },
  { name: 'Asphalt', colours: [PALETTE.road], streaks: [PALETTE.roadStreak], mix: 'Mars black with a little burnt umber and white, over the modelling paste.' },
  { name: 'Gravel', colours: [PALETTE.gravel], streaks: [PALETTE.gravelStreak], mix: 'White, raw umber and Payne’s grey.' },
  { name: 'Parapets', colours: [PALETTE.wall], streaks: [PALETTE.wallCap], mix: 'Titanium white with a speck of raw umber for the whitewash; more umber for the blocks between.' },
];

export const hex = (color: RGB) => `#${color.map((value) => Math.round(value * 255).toString(16).padStart(2, '0')).join('')}`;

const FAMILY_OF = new Map(FAMILIES.flatMap((family) => [...family.colours, ...family.streaks].map((color) => [hex(color), family] as const)));
export const familyOf = (stroke: PaintStroke) => FAMILY_OF.get(hex(stroke.color));

// ---------- the strokes ----------

// Square to a line at its `index`th point, or straight down the canvas for the face of a wall, which hangs from it.
function normalAt(points: Vec[], index: number, hangs: boolean): Vec {
  if (hangs) return [0, 1];
  const a = points[Math.max(0, index - 1)]!;
  const b = points[Math.min(points.length - 1, index + 1)]!;
  const size = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [-(b[1] - a[1]) / size, (b[0] - a[0]) / size];
}

// The line the tool follows as far as there is paint, with the half-width there: a machine drives on past the end.
export function centreline(stroke: PaintStroke): { points: Vec[]; widths: number[] } {
  const count = Math.min(stroke.points.length, Math.floor((stroke.paintLength ?? stroke.length) / STEP) + 1);
  return { points: stroke.points.slice(0, count), widths: stroke.widths.slice(0, count) };
}

// How far out the paint reaches, in half-widths: the torn edges fall a little short of the stroke's full width.
const reach = (stroke: PaintStroke) => 1 - 0.05 * stroke.rag;

// Both edges of a stroke, from where the tool lands to where it lifts.
export function edges(stroke: PaintStroke): [Vec[], Vec[]] {
  const { points, widths } = centreline(stroke);
  const out = reach(stroke);
  const sides: [Vec[], Vec[]] = [[], []];
  points.forEach((point, index) => {
    const [nx, ny] = normalAt(points, index, stroke.stones !== undefined);
    const w = widths[index]! * out;
    sides[0].push([point[0] + nx * w, point[1] + ny * w]);
    sides[1].push([point[0] - nx * w, point[1] - ny * w]);
  });
  return sides;
}

export function outline(stroke: PaintStroke): Vec[] {
  const [left, right] = edges(stroke);
  return [...left, ...right.reverse()];
}

export const path = (points: Vec[], closed = false) => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}${closed ? 'Z' : ''}`;

export interface Measures {
  from: Vec;
  to: Vec;
  // The stroke's full width, at its narrowest and its widest, in millimetres.
  narrowest: number;
  widest: number;
  length: number;
}

export function measure(stroke: PaintStroke): Measures {
  const { points, widths } = centreline(stroke);
  const full = widths.map((width) => width * 2 * reach(stroke));
  return {
    from: points[0]!,
    to: points[points.length - 1]!,
    narrowest: Math.min(...full),
    widest: Math.max(...full),
    length: (points.length - 1) * STEP,
  };
}

const HEADINGS = ['to the right', 'down to the right', 'down', 'down to the left', 'to the left', 'up to the left', 'up', 'up to the right'];

// Which way the tool travels overall, from where it lands to where it lifts.
export function heading(from: Vec, to: Vec) {
  const eighth = Math.round(Math.atan2(to[1] - from[1], to[0] - from[0]) / (Math.PI / 4));
  return HEADINGS[(eighth + 8) % 8]!;
}

// ---------- the grid ----------

// A grid of 8 by 10 squares over the canvas, 10 cm on a side on the painting's own canvas, named like a map: the
// columns A to H from the left, the rows 1 to 10 from the top.
export const GRID = { columns: 8, rows: 10, size: CANVAS.width / 8 } as const;
export const COLUMNS = 'ABCDEFGH';

export function cellAt([x, y]: Vec) {
  const column = Math.min(GRID.columns - 1, Math.max(0, Math.floor(x / GRID.size)));
  const row = Math.min(GRID.rows - 1, Math.max(0, Math.floor(y / GRID.size)));
  return `${COLUMNS[column]}${row + 1}`;
}

// ---------- the guide lines ----------

export interface Guides {
  skyline: Vec[];
  // Where the snow and rock give way to scree, and the scree to grass.
  summitFoot: Vec[];
  grassLine: Vec[][];
  // How far down the snow reaches, and where the summits turn from the light.
  snowLine: Vec[][];
  shade: Vec[][];
  // The road's two edges, each face of the walls under it, the lay-by and the line of each parapet.
  road: Vec[][];
  walls: Vec[][];
  layBy: Vec[][];
  parapets: Vec[][];
}

// The lines across the canvas where `at(x)` gives a height, broken where it gives none, and where `side(x)` changes.
function across(at: (x: number) => number | null, step = 4, side: (x: number) => unknown = () => 0): Vec[][] {
  const lines: Vec[][] = [];
  let line: Vec[] = [];
  for (let x = 0; x <= CANVAS.width; x += step) {
    const y = at(x);
    if (y === null || (x > 0 && side(x) !== side(x - step))) {
      if (line.length > 1) lines.push(line);
      line = [];
    }
    if (y !== null) line.push([x, y]);
  }
  if (line.length > 1) lines.push(line);
  return lines;
}

export function guides(strokes: Stroke[]): Guides {
  const paint = (part: Part) => strokes.filter((stroke): stroke is PaintStroke => stroke.type === 'paint' && stroke.part === part);
  const onSummits = (x: number, y: number) => y > skyline(x) && y < summitFoot(x);
  // Where the light changes, on a line straight down the summits from the skyline to their foot.
  const turns: Vec[][] = [];
  for (let x = 1; x <= CANVAS.width; x++) {
    if (litFace(x) !== litFace(x - 1)) turns.push([[x, skyline(x)], [x, summitFoot(x)]]);
  }
  return {
    skyline: across((x) => skyline(x))[0]!,
    summitFoot: across((x) => summitFoot(x))[0]!,
    grassLine: across((x) => (grassLine(x) > summitFoot(x) + 4 ? grassLine(x) : null)),
    // Broken where the light changes, so each face has its own line.
    snowLine: across((x) => (onSummits(x, snowLine(x)) ? snowLine(x) : null), 2, litFace),
    shade: turns,
    road: paint('road').flatMap(edges),
    walls: paint('walls').map(outline),
    layBy: paint('lay-by').map(outline),
    parapets: paint('parapets').map((stroke) => centreline(stroke).points),
  };
}

// ---------- the paint ----------

// How much paint goes on, on top of what ends up on the canvas: what the knife scrapes off the strokes beneath it,
// and what is left on the palette.
const ALLOWANCE = 1.5;

export interface Paint {
  family: Family;
  // How much of the canvas it shows on in the finished painting, in square millimetres.
  area: number;
  // How much to mix, in cubic millimetres.
  volume: number;
}

// How much of the canvas each stroke still shows on once the painting is finished, in square millimetres. Each one is
// laid in turn into a grid of 2 mm cells, over the ones before it.
export function visibleAreas(strokes: Stroke[]): number[] {
  const cell = 2;
  const columns = CANVAS.width / cell;
  const rows = CANVAS.height / cell;
  const top = new Int32Array(columns * rows).fill(-1);
  strokes.forEach((stroke, index) => {
    if (stroke.type !== 'paint' || stroke.pencil) return;
    const { points, widths } = centreline(stroke);
    const out = reach(stroke);
    points.forEach((point, i) => {
      const [nx, ny] = normalAt(points, i, stroke.stones !== undefined);
      const next = points[Math.min(points.length - 1, i + 1)]!;
      // Halfway to the next point as well, so no cell is missed between them.
      for (const t of [0, 0.5]) {
        const x = point[0] + (next[0] - point[0]) * t;
        const y = point[1] + (next[1] - point[1]) * t;
        const w = widths[i]! * out;
        for (let d = -w; d <= w; d += cell / 2) {
          const column = Math.floor((x + nx * d) / cell);
          const row = Math.floor((y + ny * d) / cell);
          if (column >= 0 && column < columns && row >= 0 && row < rows) top[row * columns + column] = index;
        }
      }
    });
  });
  const areas = strokes.map(() => 0);
  for (const index of top) if (index >= 0) areas[index]! += cell * cell;
  return areas;
}

// What to mix of each family of colours, in the order they go on.
export function paints(strokes: Stroke[], areas = visibleAreas(strokes)): Paint[] {
  const out = new Map(FAMILIES.map((family) => [family, { family, area: 0, volume: 0 }]));
  strokes.forEach((stroke, index) => {
    if (stroke.type !== 'paint' || stroke.pencil) return;
    const paint = out.get(familyOf(stroke)!)!;
    paint.area += areas[index]!;
    paint.volume += areas[index]! * stroke.thickness * ALLOWANCE;
  });
  return [...out.values()];
}

// ---------- measures on a real canvas ----------

export const millimetres = (mm: number) => `${mm.toFixed(mm < 10 ? 1 : 0)} mm`;
const centimetres = (mm: number) => `${(mm / 10).toFixed(mm < 100 ? 1 : 0)} cm`;

// A size on the canvas: in millimetres while it is small, then in centimetres.
export const size = (mm: number) => (mm < 20 ? millimetres(mm) : centimetres(mm));

// From one size to another, both in the unit of the larger, or the one size when both come out the same.
export function sizes(low: number, high: number, unit = size) {
  const larger = unit === size && high >= 20 ? centimetres : unit === size ? millimetres : unit;
  const [a, b] = [larger(low), larger(high)];
  return a === b ? a : `${a.split(' ')[0]}–${b}`;
}

// Paint in tubes and tubs: millilitres, rounded up to what is worth measuring out, and litres from a litre.
export function millilitres(mm3: number) {
  const ml = mm3 / 1000;
  if (ml < 5) return 'a little';
  const step = ml < 100 ? 5 : ml < 500 ? 10 : ml < 1000 ? 50 : 100;
  const rounded = Math.ceil(ml / step) * step;
  return rounded >= 1000 ? `${(rounded / 1000).toFixed(1)} l` : `${rounded} ml`;
}

// Where a point is on the canvas: its square, and how far it is from the left edge and the top, to measure with a rule.
// A knife often lands or lifts just off the canvas, which is said as how far off which edge.
export function where([x, y]: Vec, scale: number) {
  const centimetres = (mm: number) => `${((mm * scale) / 10).toFixed(1)} cm`;
  const across = x < 0 ? `${centimetres(-x)} off the left edge` : x > CANVAS.width ? `${centimetres(x - CANVAS.width)} off the right edge` : `${centimetres(x)} across`;
  const down = y < 0 ? `${centimetres(-y)} above the top` : y > CANVAS.height ? `${centimetres(y - CANVAS.height)} below the bottom` : `${centimetres(y)} down`;
  return `${cellAt([x, y])}, ${across}, ${down}`;
}
