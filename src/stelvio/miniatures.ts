// The tiny figures, drawn once into an atlas in millimetres on the canvas, and well over the road's scale so they can
// still be made out at the size of the painting. The rider is seen from above, facing +x. The 911 is seen from the
// side, facing +x, so the bike on its roof stands up the way it does on the real car. The hotels at the top of the
// pass are seen from the front, standing on the skyline.
import { CAR_STANDS, type Sprite } from './composition';
import { RACK_911, SIDE_911 } from './side911';

// Pixels per millimetre in the atlas: enough to stay sharp when the view is zoomed in on them.
const SCALE = 12;
// Millimetres on the canvas to the 911's metre, at the bottom of the canvas.
const CAR_SIZE = 10;

export interface SpriteFrame {
  // Half the size of the figure's square on the canvas, along and across its direction of travel.
  half: readonly [number, number];
  // Its place in the atlas, in texture coordinates: u0, v0, u1, v1.
  rect: readonly [number, number, number, number];
  // Whether it throws a shadow onto the paint around it. Buildings on the skyline would only throw one onto the sky.
  shadow: boolean;
}

// Each figure's square on the canvas, where it sits in the atlas, and how much it is enlarged from its drawing.
const LAYOUT: Record<Sprite, { half: readonly [number, number]; x: number; y: number; size: number; shadow: boolean }> = {
  // Standing up off the canvas, the 911 carries its own shadow, on the ground under it.
  car: { half: [26, 11.3], x: 0, y: 0, size: CAR_SIZE, shadow: false },
  cyclist: { half: [13, 8], x: 640, y: 0, size: 2, shadow: true },
  pass: { half: [36, 16], x: 0, y: 288, size: 1, shadow: false },
};
const ATLAS = { width: 960, height: 672 };

function frame(sprite: Sprite): SpriteFrame {
  const { half, x, y, shadow } = LAYOUT[sprite];
  const [u0, v0] = [x / ATLAS.width, y / ATLAS.height];
  return { half, shadow, rect: [u0, v0, u0 + (half[0] * 2 * SCALE) / ATLAS.width, v0 + (half[1] * 2 * SCALE) / ATLAS.height] };
}

export const SPRITES: Record<Sprite, SpriteFrame> = { car: frame('car'), cyclist: frame('cyclist'), pass: frame('pass') };

type Point = readonly [number, number];

// A closed outline through `points`, rounded off with Catmull-Rom curves.
function smooth(context: CanvasRenderingContext2D, points: Point[]) {
  const at = (i: number) => points[(i + points.length) % points.length]!;
  context.beginPath();
  context.moveTo(...at(0));
  for (let i = 0; i < points.length; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    context.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
  context.closePath();
}

// Half an outline from front to back on the +y side, mirrored to make the whole.
const mirrored = (half: Point[]): Point[] => [...half, ...half.toReversed().map(([x, y]): Point => [x, -y])];

function line(context: CanvasRenderingContext2D, points: Point[], width: number, color: string) {
  context.beginPath();
  context.moveTo(...points[0]!);
  points.slice(1).forEach((point) => context.lineTo(...point));
  context.lineWidth = width;
  context.strokeStyle = color;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.stroke();
}

function ellipse(context: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string) {
  context.beginPath();
  context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  context.fillStyle = color;
  context.fill();
}

function ring(context: CanvasRenderingContext2D, [x, y]: Point, radius: number, width: number, color: string) {
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.lineWidth = width;
  context.strokeStyle = color;
  context.stroke();
}

// ---------- the 911 ----------

// The 911 is drawn in metres, x forward and y down, from the ground under the middle of the car. The car itself is
// traced from the garage's model (side911.ts); the bike and the rack are drawn here, where the garage fits them.
const { fork: FORK, lean: LEAN, pitch: PITCH, cradle: CRADLE, out: OFF_WINDOW } = RACK_911;

// What each traced part of the car is painted in, in the order they go on. The whole silhouette goes first, so the
// hairline gaps between the parts come out dark, like ink.
const SIDE_COLORS: [keyof typeof SIDE_911, string][] = [
  ['silhouette', '#0a0c0b'],
  ['tyre', '#141415'],
  ['wheel', '#262628'],
  ['wheelLight', '#4c4c48'],
  ['disc', '#5c5e61'],
  ['caliper', '#0e0e0f'],
  // Oak Green Metallic Neo: almost black where the body turns under, lighting up green where it turns to the sky.
  ['paint', '#143a28'],
  ['paintDark', '#0a2016'],
  ['paintLight', '#25583e'],
  ['paintShine', '#4f8c69'],
  ['trim', '#0e0f10'],
  ['chrome', '#b8bcc0'],
  ['glass', '#0c1316'],
  ['glassLight', '#2c4049'],
  ['headlight', '#d3dfe4'],
  ['red', '#b0141e'],
];

// A tube of the frame in Rotten Candy: darker on the side away from the light, lighter along the side towards it.
function tube(context: CanvasRenderingContext2D, a: Point, b: Point, width: number) {
  const size = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let [nx, ny] = [-(b[1] - a[1]) / size, (b[0] - a[0]) / size];
  // The light is at the top left.
  if (nx * -0.5 + ny * -0.85 < 0) [nx, ny] = [-nx, -ny];
  const shifted = (k: number): Point[] => [
    [a[0] + nx * width * k, a[1] + ny * width * k],
    [b[0] + nx * width * k, b[1] + ny * width * k],
  ];
  line(context, [a, b], width, '#b06d74');
  line(context, shifted(0.14), width * 0.7, '#dc9a9c');
  line(context, shifted(0.3), width * 0.18, '#f6d2cd');
}

// The Rose Backroad, from its right side, front wheel off. Its own geometry, in metres from the ground under the bottom
// bracket, placed with the front axle in the fork mount.
function bike(context: CanvasRenderingContext2D) {
  context.save();
  context.translate(...FORK);
  context.rotate(PITCH);
  const at = (z: number, y: number): Point => [z - 0.613, 0.351 - y];
  const rear = at(-0.413, 0.351);
  const crank = at(0, 0.276);
  // The rear wheel: tyre, rim and spokes, with the cassette on this side and the brake disc behind it.
  ring(context, rear, 0.331, 0.04, '#1f1e1c');
  ring(context, rear, 0.298, 0.026, '#0e0e0f');
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6 + 0.1;
    line(context, [[rear[0] + Math.cos(angle) * 0.03, rear[1] + Math.sin(angle) * 0.03], [rear[0] + Math.cos(angle) * 0.287, rear[1] + Math.sin(angle) * 0.287]], 0.006, 'rgb(175 178 182 / 0.6)');
  }
  ellipse(context, ...rear, 0.052, 0.052, '#6c6e72');
  ellipse(context, ...rear, 0.024, 0.024, '#2a2b2e');

  // The tubes a little heavier than the real ones, so the frame still shows at the size of the painting.
  tube(context, crank, at(-0.4, 0.351), 0.038);
  tube(context, at(-0.125, 0.69), at(-0.4, 0.36), 0.032);
  tube(context, crank, at(-0.145, 0.77), 0.055);
  tube(context, at(0.015, 0.29), at(0.43, 0.725), 0.072);
  tube(context, at(-0.14, 0.765), at(0.405, 0.84), 0.055);
  tube(context, at(0.444, 0.705), at(0.4, 0.86), 0.068);
  tube(context, at(0.444, 0.71), at(0.53, 0.53), 0.056);
  tube(context, at(0.53, 0.53), at(0.61, 0.36), 0.04);

  // Seatpost and saddle; spacers, stem and the flared drop bar, seen end on, with a hood on top.
  line(context, [at(-0.145, 0.77), at(-0.199, 0.947)], 0.028, '#141416');
  smooth(context, [at(-0.335, 0.988), at(-0.2, 0.99), at(-0.065, 0.968), at(-0.055, 0.952), at(-0.2, 0.948), at(-0.33, 0.958)]);
  context.fillStyle = '#151516';
  context.fill();
  line(context, [at(-0.3, 0.986), at(-0.12, 0.982)], 0.008, '#3a3a3d');
  line(context, [at(0.4, 0.85), at(0.389, 0.885)], 0.04, '#141416');
  line(context, [at(0.388, 0.878), at(0.49, 0.89)], 0.036, '#141416');
  line(context, [at(0.49, 0.888), at(0.565, 0.888), at(0.602, 0.858), at(0.604, 0.81), at(0.572, 0.778)], 0.03, '#121214');
  line(context, [at(0.55, 0.895), at(0.596, 0.912)], 0.032, '#121214');
  // The drivetrain on this side: chain, rear derailleur, chainring, and the crank with its pedal.
  line(context, [at(0, 0.366), at(-0.413, 0.401)], 0.008, '#2b2b2e');
  line(context, [at(0, 0.186), at(-0.39, 0.25), at(-0.4, 0.29)], 0.008, '#2b2b2e');
  line(context, [at(-0.41, 0.33), at(-0.4, 0.25)], 0.03, '#141416');
  ring(context, crank, 0.082, 0.02, '#1a1a1c');
  ellipse(context, ...crank, 0.032, 0.032, '#1a1a1c');
  line(context, [crank, at(0.11, 0.145)], 0.024, '#1a1a1c');
  line(context, [at(0.08, 0.14), at(0.145, 0.15)], 0.02, '#0f0f10');
  context.restore();
}

// The rack: a white board on cups on the roof with the fork mount on it, and a cup and cradle on the rear window
// under the rear tyre. The mount goes on after the bike, over the ends of the fork.
function rack(context: CanvasRenderingContext2D, mount: boolean) {
  // The board leans with the roof, which falls away towards the tail here.
  context.save();
  context.translate(...FORK);
  context.rotate(-LEAN);
  if (mount) {
    line(context, [[-0.08, 0.025], [0.03, 0.025]], 0.06, '#151517');
    ellipse(context, 0, 0, 0.013, 0.013, '#b6b9bd');
    line(context, [[-0.01, -0.005], [-0.11, -0.03]], 0.016, '#c8202a');
  } else {
    smooth(context, [[-0.09, 0.133], [0.09, 0.133], [0.06, 0.105], [-0.06, 0.105]]);
    context.fillStyle = '#0e0e0f';
    context.fill();
    line(context, [[0, 0.11], [0, 0.085]], 0.05, '#151517');
    line(context, [[-0.125, 0.07], [0.125, 0.07]], 0.03, '#eceae5');
    line(context, [[-0.12, 0.083], [0.12, 0.083]], 0.006, '#b9b6ae');
  }
  context.restore();
  if (mount) return;
  // The cup on the window, and the cradle up from it to the tyre.
  const [ox, oy] = OFF_WINDOW;
  line(context, [[CRADLE[0] + oy * 0.05, CRADLE[1] - ox * 0.05], [CRADLE[0] - oy * 0.05, CRADLE[1] + ox * 0.05]], 0.02, '#0e0e0f');
  line(context, [CRADLE, [CRADLE[0] + ox * 0.064, CRADLE[1] + oy * 0.064]], 0.06, '#151517');
}

// The 911 from the garage: a 992 in Oak Green Metallic Neo, seen from its right side, with the Rose Backroad on the
// roof the way it rides in the photos: the fork on the mount, the front wheel off, and the rear wheel on the rear
// window.
function car(context: CanvasRenderingContext2D) {
  // The middle of the figure's square is CAR_STANDS above the ground, leaving room above the car for the bike.
  context.translate(0, CAR_STANDS / CAR_SIZE);

  // Its shadow on the ground, falling a little forward of it: the sun is high, and on the left.
  context.save();
  context.translate(0.2, 0);
  context.scale(1, 0.05);
  const shadow = context.createRadialGradient(0, 0, 0, 0, 0, 2.35);
  shadow.addColorStop(0, 'rgb(12 16 14 / 0.6)');
  shadow.addColorStop(0.75, 'rgb(12 16 14 / 0.45)');
  shadow.addColorStop(1, 'rgb(12 16 14 / 0)');
  context.fillStyle = shadow;
  context.beginPath();
  context.arc(0, 0, 2.35, 0, Math.PI * 2);
  context.fill();
  context.restore();

  // The traced paths are in millimetres.
  context.save();
  context.scale(0.001, 0.001);
  for (const [part, color] of SIDE_COLORS) {
    context.fillStyle = color;
    context.fill(new Path2D(SIDE_911[part]));
  }
  context.restore();

  rack(context, false);
  bike(context);
  rack(context, true);
}

// Someone on the climb on a white bike, in a red jersey, white helmet and white shoes, which is what stays
// visible against the charcoal of the road.
function cyclist(context: CanvasRenderingContext2D) {
  const tyre = '#19191b';
  const skin = '#d29a78';
  const white = '#f1f0ea';
  line(context, [[-5.1, 0], [-1, 0]], 0.46, tyre);
  line(context, [[1, 0], [5.1, 0]], 0.46, tyre);
  line(context, [[-4.9, 0], [-1.2, 0]], 0.12, '#55555a');
  line(context, [[1.2, 0], [4.9, 0]], 0.12, '#55555a');
  // Frame, saddle and bar.
  line(context, [[-3.05, 0], [2.6, 0]], 0.34, white);
  line(context, [[-2.6, 0], [-1.6, 0]], 0.5, '#2a2a2e');
  line(context, [[2.3, -1.12], [2.42, 0], [2.3, 1.12]], 0.32, white);
  // Legs at either end of the pedal stroke: one knee forward, the other back. Shoes on the pedals.
  line(context, [[-1.2, 0.45], [0.55, 0.82], [0.1, 0.98]], 0.74, '#1f2024');
  line(context, [[-1.2, -0.45], [-0.25, -0.82], [-0.8, -0.98]], 0.74, '#1f2024');
  line(context, [[0.4, 0.98], [-0.05, 1.02]], 0.52, skin);
  line(context, [[-0.4, -0.98], [-0.95, -1.02]], 0.52, skin);
  ellipse(context, 0.15, 1.08, 0.62, 0.3, white);
  ellipse(context, -0.95, -1.08, 0.62, 0.3, white);
  // Back and shoulders.
  smooth(context, mirrored([[1.35, 0.2], [1.2, 1.08], [0.4, 1.18], [-0.9, 0.88], [-1.85, 0.52], [-2.05, 0.15]]));
  const jersey = context.createLinearGradient(0, -1.2, 0, 1.2);
  jersey.addColorStop(0, '#b23a2d');
  jersey.addColorStop(0.45, '#ef6a52');
  jersey.addColorStop(1, '#a8352a');
  context.fillStyle = jersey;
  context.fill();
  line(context, [[-1.85, -0.42], [1.15, -0.42]], 0.18, 'rgb(255 240 230 / 0.85)');
  line(context, [[-1.85, 0.42], [1.15, 0.42]], 0.18, 'rgb(255 240 230 / 0.85)');
  // Arms out to the hoods.
  for (const side of [-1, 1]) {
    line(context, [[0.95, side * 1.0], [2.3, side * 1.0]], 0.42, skin);
    line(context, [[0.75, side * 1.04], [1.3, side * 1.04]], 0.48, '#e05a47');
  }
  // Helmet.
  ellipse(context, 1.6, 0, 0.9, 0.68, white);
  line(context, [[1.05, -0.26], [2.2, -0.26]], 0.1, '#9a9a94');
  line(context, [[1.05, 0.26], [2.2, 0.26]], 0.1, '#9a9a94');
}

// The hotels at the top of the pass, from the front: a big block with a hipped roof on the left of the road, a
// smaller house with a red gable on the right, and a little one beyond it. They stand on the saddle, with their
// roofs against the sky.
function pass(context: CanvasRenderingContext2D) {
  const ground = 6;
  const building = (left: number, right: number, top: number, roof: Point[], roofColor: string, rows: number[], columns: number[]) => {
    const wall = context.createLinearGradient(left, 0, right, 0);
    wall.addColorStop(0, '#f4efe3');
    wall.addColorStop(1, '#d6cdbb');
    context.fillStyle = wall;
    context.fillRect(left, top, right - left, ground - top);
    context.beginPath();
    context.moveTo(...roof[0]!);
    roof.slice(1).forEach((point) => context.lineTo(...point));
    context.closePath();
    context.fillStyle = roofColor;
    context.fill();
    context.fillStyle = '#2f3a46';
    for (const y of rows) for (const x of columns) context.fillRect(x, y, 1.25, 1.6);
  };
  const across = (from: number, count: number, gap: number) => Array.from({ length: count }, (_, i) => from + i * gap);
  building(-32, -7, -5, [[-33, -5], [-29, -10.5], [-10, -10.5], [-6, -5]], '#4b5058', [-3.2, 0, 3.2], across(-30.2, 8, 2.85));
  context.fillStyle = '#3b3f45';
  context.fillRect(-26, -12.5, 1.4, 2.5);
  building(6, 21, -1, [[5, -1], [13.5, -8], [22, -1]], '#8b3f2c', [0.9, 3.6], across(7.6, 5, 2.85));
  building(23, 31, 1.5, [[22.4, 1.5], [27, -3.5], [31.6, 1.5]], '#5a5e64', [3.2], across(24.6, 2, 3.6));
  // Where the walls meet the ground.
  context.fillStyle = 'rgb(20 24 28 / 0.35)';
  context.fillRect(-33, ground - 0.4, 65, 0.8);
}

const DRAW: Record<Sprite, (context: CanvasRenderingContext2D) => void> = { car, cyclist, pass };

export function drawAtlas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS.width;
  canvas.height = ATLAS.height;
  const context = canvas.getContext('2d')!;
  for (const [name, { half, x, y, size }] of Object.entries(LAYOUT) as [Sprite, (typeof LAYOUT)[Sprite]][]) {
    context.setTransform(SCALE * size, 0, 0, SCALE * size, x + half[0] * SCALE, y + half[1] * SCALE);
    DRAW[name](context);
  }
  return canvas;
}
