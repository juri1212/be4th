import type { ReactNode } from 'react';
import { CANVAS, type Miniature, type PaintStroke, type Sprite, type Stroke, type Vec } from '../stelvio/composition';
import { COLUMNS, GRID, centreline, hex, measure, path, type Guides } from '../stelvio/template';

// The layers of the template, drawn in SVG in the canvas's own millimetres, the same over the painting on screen, on
// the sheets printed at full size and in the file to download. Lines are drawn in `currentColor`, a pixel or two
// wide whatever the scale, and labels are `text` millimetres high, so each place sets both for itself. Everything is
// set by attribute rather than by the stylesheet, so the downloaded file looks the same on its own.

const LINE = { fill: 'none', stroke: 'currentColor', vectorEffect: 'non-scaling-stroke', strokeLinejoin: 'round', strokeLinecap: 'round' } as const;

// A figure's drawing, cut from the atlas, and the part of it that isn't empty, in millimetres from its middle.
export interface FigureImage {
  href: string;
  half: readonly [number, number];
  bounds: { left: number; top: number; right: number; bottom: number };
}

export type FigureImages = Partial<Record<Sprite, FigureImage>>;

const degrees = (radians: number) => (radians * 180) / Math.PI;
const placed = ({ at, angle, scale }: Miniature) => `translate(${at[0]} ${at[1]}) rotate(${degrees(angle)}) scale(${scale})`;

export function Grid({ text, cells = false }: { text: number; cells?: boolean }) {
  const lines: string[] = [];
  for (let column = 0; column <= GRID.columns; column++) lines.push(`M${column * GRID.size} 0V${CANVAS.height}`);
  for (let row = 0; row <= GRID.rows; row++) lines.push(`M0 ${row * GRID.size}H${CANVAS.width}`);
  // Every square named in its corner, or the columns along the top and the rows down the left.
  const labels: ReactNode[] = [];
  if (cells) {
    for (let column = 0; column < GRID.columns; column++) {
      for (let row = 0; row < GRID.rows; row++) {
        labels.push(
          <text key={`${column}-${row}`} x={column * GRID.size + text * 0.5} y={row * GRID.size + text * 1.25}>
            {COLUMNS[column]}
            {row + 1}
          </text>,
        );
      }
    }
  } else {
    for (let column = 0; column < GRID.columns; column++) {
      labels.push(
        <text key={`column-${column}`} x={(column + 0.5) * GRID.size} y={text * 1.25} textAnchor="middle">
          {COLUMNS[column]}
        </text>,
      );
    }
    for (let row = 0; row < GRID.rows; row++) {
      labels.push(
        <text key={`row-${row}`} x={text * 0.5} y={(row + 0.5) * GRID.size} dy="0.35em">
          {row + 1}
        </text>,
      );
    }
  }
  return (
    <g>
      <path d={lines.join('')} {...LINE} strokeWidth={1} strokeOpacity={0.55} />
      <g fill="currentColor" fontSize={text} fontFamily="Archivo Variable, Arial, sans-serif" fontWeight={600} opacity={0.8}>
        {labels}
      </g>
    </g>
  );
}

// The point on a line nearest to `x` along the canvas.
const nearest = (line: Vec[], x: number) => line.reduce((best, point) => (Math.abs(point[0] - x) < Math.abs(best[0] - x) ? point : best));

// Where the lines across the summits and the slope are furthest apart, so their names go there.
const LABELS_AT = 430;

export function GuideLines({ guides, text }: { guides: Guides; text: number }) {
  const lines = (list: Vec[][], closed = false) => list.map((line) => path(line, closed)).join('');
  const labelled: [string, Vec[] | undefined][] = [
    ['skyline', guides.skyline],
    ['snow line', guides.snowLine.find((line) => line[0]![0] <= LABELS_AT && line[line.length - 1]![0] >= LABELS_AT)],
    ['foot of the summits', guides.summitFoot],
    ['grass line', guides.grassLine.find((line) => line[0]![0] <= LABELS_AT && line[line.length - 1]![0] >= LABELS_AT)],
  ];
  return (
    <g>
      <path d={path(guides.skyline)} {...LINE} strokeWidth={2} />
      <path d={path(guides.summitFoot) + lines(guides.grassLine)} {...LINE} strokeWidth={1.25} strokeDasharray="7 5" />
      <path d={lines(guides.snowLine) + lines(guides.shade)} {...LINE} strokeWidth={1.25} strokeDasharray="1 4" />
      <path d={lines(guides.walls, true) + lines(guides.layBy, true)} {...LINE} strokeWidth={1} />
      <path d={lines(guides.road)} {...LINE} strokeWidth={1.5} />
      <path d={lines(guides.parapets)} {...LINE} strokeWidth={1} strokeDasharray="3 2" />
      <g fill="currentColor" fontSize={text} fontFamily="Archivo Variable, Arial, sans-serif" fontStyle="italic" textAnchor="middle">
        {labelled.map(([name, line]) => {
          if (!line) return null;
          const [x, y] = nearest(line, LABELS_AT);
          return (
            <text key={name} x={x} y={y - text * 0.4}>
              {name}
            </text>
          );
        })}
      </g>
    </g>
  );
}

// The figures, as drawn, where they stand.
export function Figures({ strokes, images }: { strokes: Stroke[]; images: FigureImages }) {
  return (
    <g>
      {strokes.map((stroke, index) => {
        if (stroke.type !== 'miniature') return null;
        const image = images[stroke.sprite];
        if (!image) return null;
        const [hx, hy] = image.half;
        return <image key={index} href={image.href} x={-hx} y={-hy} width={hx * 2} height={hy * 2} transform={placed(stroke)} />;
      })}
    </g>
  );
}

// The painting in flat colour, each stroke filled in its colour over the ones before it, up to the `upTo`th.
export function FlatColours({ strokes, shapes, upTo, images }: { strokes: Stroke[]; shapes: (string | null)[]; upTo: number; images: FigureImages }) {
  const shown = strokes.slice(0, upTo);
  return (
    <g>
      {shown.map((stroke, index) => {
        if (stroke.type !== 'paint') return null;
        if (stroke.pencil) return <path key={index} d={shapes[index]!} {...LINE} stroke="#55555c" strokeWidth={1} />;
        return <path key={index} d={shapes[index]!} fill={hex(stroke.color)} />;
      })}
      <Figures strokes={shown} images={images} />
    </g>
  );
}

// An arrowhead at the end of a line, `size` millimetres long.
function arrowhead(points: Vec[], size: number) {
  const tip = points[points.length - 1]!;
  const back = points[Math.max(0, points.length - 1 - Math.ceil(size / 2))]!;
  const angle = Math.atan2(tip[1] - back[1], tip[0] - back[0]);
  const corner = (turn: number): Vec => [tip[0] - Math.cos(angle + turn) * size, tip[1] - Math.sin(angle + turn) * size];
  return path([corner(0.45), tip, corner(-0.45)]);
}

// The stroke on the easel, outlined with its number where the tool lands and the way it goes, and the next one dashed.
export function StrokeMap({ strokes, shapes, current, text, images }: { strokes: Stroke[]; shapes: (string | null)[]; current: number; text: number; images: FigureImages }) {
  return (
    <g>
      {[current, current + 1].map((index) => {
        if (index >= strokes.length) return null;
        const stroke = strokes[index]!;
        const now = index === current;
        if (stroke.type === 'miniature') {
          const image = images[stroke.sprite];
          if (!image) return null;
          const { left, top, right, bottom } = image.bounds;
          const pad = 2;
          return (
            <g key={index} transform={placed(stroke)}>
              <rect x={left - pad} y={top - pad} width={right - left + pad * 2} height={bottom - top + pad * 2} {...LINE} strokeWidth={now ? 2.5 : 1} strokeDasharray={now ? undefined : '4 3'} />
            </g>
          );
        }
        // Where the tool lands, kept far enough inside the canvas to read: some strokes start off its edge.
        const [x, y] = centreline(stroke).points[0]!;
        const size = now ? text * 1.3 : text;
        const label = (
          <text
            x={Math.min(CANVAS.width - size, Math.max(size, x))}
            y={Math.min(CANVAS.height - size, Math.max(size, y))}
            dy="0.35em"
            textAnchor="middle"
            fontSize={size}
            fontWeight={now ? 750 : 600}
            fill="currentColor"
          >
            {index + 1}
          </text>
        );
        return (
          <g key={index} opacity={now ? 1 : 0.8}>
            <path d={shapes[index]!} {...LINE} strokeWidth={now ? 2.5 : 1} strokeDasharray={now ? undefined : '4 3'} />
            {now && !stroke.pencil && <Direction stroke={stroke} />}
            {label}
          </g>
        );
      })}
    </g>
  );
}

function Direction({ stroke }: { stroke: PaintStroke }) {
  const { points } = centreline(stroke);
  const size = Math.min(26, Math.max(5, measure(stroke).widest * 0.22));
  return (
    <g>
      <path d={path(points)} {...LINE} strokeWidth={1.5} strokeDasharray="2 4" />
      <path d={arrowhead(points, size)} {...LINE} strokeWidth={2.5} />
    </g>
  );
}
