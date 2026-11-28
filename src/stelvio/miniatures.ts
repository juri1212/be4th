// The tiny figures on the road, seen from above and drawn once into an atlas. Each faces +x, in millimetres on the
// canvas. Both are drawn well over the road's scale, so they can still be made out at the size of the painting.
import type { Sprite } from './composition';

// Pixels per millimetre in the atlas: enough to stay sharp when the view is zoomed in on them.
const SCALE = 12;

export interface SpriteFrame {
  // Half the size of the figure's square on the canvas, along and across its direction of travel.
  half: readonly [number, number];
  // Its place in the atlas, in texture coordinates: u0, v0, u1, v1.
  rect: readonly [number, number, number, number];
}

// Each figure's square on the canvas, where it sits in the atlas, and how much it is enlarged from its drawing.
const LAYOUT: Record<Sprite, { half: readonly [number, number]; x: number; size: number }> = {
  car: { half: [21, 11], x: 0, size: 1.5 },
  cyclist: { half: [13, 8], x: 512, size: 2 },
};
const ATLAS = { width: 824, height: 264 };

function frame(sprite: Sprite): SpriteFrame {
  const { half, x } = LAYOUT[sprite];
  return { half, rect: [x / ATLAS.width, 0, (x + half[0] * 2 * SCALE) / ATLAS.width, (half[1] * 2 * SCALE) / ATLAS.height] };
}

export const SPRITES: Record<Sprite, SpriteFrame> = { car: frame('car'), cyclist: frame('cyclist') };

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

// A 911 of the 992 generation in Oak Green Metallic, with a glass roof and the gravel bike on its rack.
function car(context: CanvasRenderingContext2D) {
  const body = mirrored([
    [11, 0.3],
    [10.85, 2],
    [10.3, 3.45],
    [9.3, 4.25],
    [7.6, 4.5],
    [5.6, 4.38],
    [3.8, 4.15],
    [0.8, 4.12],
    [-2.6, 4.3],
    [-5.2, 4.68],
    [-8.1, 4.62],
    [-9.9, 4.2],
    [-10.75, 3.2],
    [-11, 1.6],
    [-11, 0.3],
  ]);
  const paint = context.createLinearGradient(0, -4.7, 0, 4.7);
  paint.addColorStop(0, '#163a29');
  paint.addColorStop(0.3, '#2f6a4b');
  paint.addColorStop(0.5, '#3f7d5b');
  paint.addColorStop(0.7, '#2a6044');
  paint.addColorStop(1, '#123224');
  smooth(context, body);
  context.fillStyle = paint;
  context.fill();
  context.lineWidth = 0.22;
  context.strokeStyle = '#0d2219';
  context.stroke();

  // Light across the tops of the front wings and the rear haunches.
  for (const side of [-1, 1]) {
    ellipse(context, 7.2, side * 3.1, 2.6, 0.75, 'rgb(140 196 164 / 0.35)');
    ellipse(context, -6.4, side * 3.4, 3, 0.8, 'rgb(140 196 164 / 0.3)');
    // Headlights, and the door mirrors.
    ellipse(context, 9.05, side * 3.15, 0.95, 0.72, '#22302b');
    ellipse(context, 9.1, side * 3.12, 0.72, 0.52, '#dfe8ea');
    ellipse(context, 2.3, side * 4.75, 0.6, 0.38, '#24563c');
  }

  // Windscreen, glass roof and rear window, dark with a cool reflection.
  const glass = context.createLinearGradient(4, -3, -7, 3);
  glass.addColorStop(0, '#2a3b42');
  glass.addColorStop(0.45, '#10181b');
  glass.addColorStop(1, '#1b272c');
  smooth(context, mirrored([[3.95, 0.3], [3.85, 3.4], [1.0, 3.12], [-3.5, 3.1], [-6.9, 2.45], [-7.15, 0.3]]));
  context.fillStyle = glass;
  context.fill();
  // The roof's frame between the panes.
  line(context, [[1.05, -3.1], [1.05, 3.1]], 0.32, '#2f6a4b');
  line(context, [[-3.55, -3.05], [-3.55, 3.05]], 0.32, '#2f6a4b');
  line(context, [[3.3, -2.6], [2.1, 1.2]], 0.35, 'rgb(190 215 225 / 0.45)');

  // The engine lid's grille and the light bar across the tail.
  for (let i = 0; i < 6; i++) line(context, [[-7.7 - i * 0.32, -1.7], [-7.7 - i * 0.32, 1.7]], 0.12, '#0f261b');
  line(context, [[-10.82, -3.3], [-10.95, 0], [-10.82, 3.3]], 0.28, '#b0161f');

  // The rack's board, and the bike on it: forks on the mount, front wheel off, rear wheel strapped on the tail.
  line(context, [[1.6, -0.15], [-3.2, -0.15]], 1.1, '#26272a');
  line(context, [[-2.4, -0.15], [-6, -0.15]], 0.5, '#111112');
  line(context, [[1.25, -0.15], [-2.1, -0.15]], 0.42, '#dc9a9c');
  line(context, [[-2.1, -0.15], [-4.2, -0.5]], 0.2, '#dc9a9c');
  line(context, [[-2.1, -0.15], [-4.2, 0.2]], 0.2, '#dc9a9c');
  ellipse(context, -2.35, -0.15, 0.7, 0.3, '#18181a');
  line(context, [[1.5, -1.15], [1.6, -0.15], [1.5, 0.85]], 0.3, '#1c1c1e');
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

const DRAW: Record<Sprite, (context: CanvasRenderingContext2D) => void> = { car, cyclist };

export function drawAtlas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS.width;
  canvas.height = ATLAS.height;
  const context = canvas.getContext('2d')!;
  for (const [name, { half, x, size }] of Object.entries(LAYOUT) as [Sprite, (typeof LAYOUT)[Sprite]][]) {
    context.setTransform(SCALE * size, 0, 0, SCALE * size, x + half[0] * SCALE, half[1] * SCALE);
    DRAW[name](context);
  }
  return canvas;
}
