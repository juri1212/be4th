import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import PageLayout from '../components/PageLayout';
import { ArrowLeft, ArrowRight } from '../components/icons';
import { Figures, FlatColours, Grid, GuideLines, StrokeMap, type FigureImages } from '../components/TemplateLayers';
import { CANVAS, DURATION, compose, type PaintStroke, type Part, type Sprite, type Stroke } from '../stelvio/composition';
import type { Painting } from '../stelvio/painting';
import { PARTS, SIZES, centreline, familyOf, guides, heading, hex, measure, millilitres, millimetres, outline, paints, path, size as length, sizes, where } from '../stelvio/template';
import '../styles/stelvio-template.css';

type Background = 'painting' | 'flat' | 'blank';
type Status = 'loading' | 'ready' | 'failed';
type Layer = 'grid' | 'guides' | 'strokes';

const BACKGROUNDS: { value: Background; label: string }[] = [
  { value: 'painting', label: 'Painting' },
  { value: 'flat', label: 'Flat colour' },
  { value: 'blank', label: 'Blank' },
];

const LAYERS: { value: Layer; label: string }[] = [
  { value: 'grid', label: 'Grid' },
  { value: 'guides', label: 'Guide lines' },
  { value: 'strokes', label: 'Strokes' },
];

// Paper for the sheets, in millimetres, each printed portrait with a margin all round that every printer can reach.
// Neighbouring sheets overlap, so they can be laid edge to dashed line.
const PAPERS = { A4: [210, 297], A3: [297, 420], Letter: [216, 279] } as const;
type Paper = keyof typeof PAPERS;
const MARGIN = 8;
const OVERLAP = 10;

// The figures, and how long each is in life, to say what scale it is painted at.
const FIGURES: Record<Sprite, { name: string; note: string; length?: number; ground: string }> = {
  cyclist: { name: 'The rider', note: 'From above, climbing: red jersey, white helmet and shoes, white bike.', length: 1750, ground: '#2b2a2a' },
  car: { name: 'The 911', note: 'From the side, pulled over in the lay-by, with the pink gravel bike on the roof rack.', length: 4519, ground: '#99948b' },
  pass: { name: 'The hotels', note: 'From the front, on the skyline at the top of the pass.', ground: '#86c6e8' },
};

// Model railway scales, for figures that can be bought rather than painted.
const MODEL_SCALES = [
  ['H0', 87],
  ['TT', 120],
  ['N', 160],
  ['Z', 220],
] as const;

const PENCIL_LINES = ['The skyline, from edge to edge.', 'The middle of the road, from the bottom edge up the hairpins to the pass.'];

const STORAGE = 'be4th:stelvio-template';

function load(key: string): string | null {
  try {
    return localStorage.getItem(`${STORAGE}:${key}`);
  } catch {
    return null;
  }
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(`${STORAGE}:${key}`, value);
  } catch {
    // Without storage the page forgets where it was, which is all.
  }
}

const randomSeed = () => Math.floor(Math.random() * 100_000);
const isPaint = (stroke: Stroke): stroke is PaintStroke => stroke.type === 'paint';

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// The figures cut from the atlas the painting draws them in, with the part of each that isn't empty.
async function cutFigures(): Promise<FigureImages> {
  const { SPRITES, drawAtlas } = await import('../stelvio/miniatures');
  const atlas = drawAtlas();
  const out: FigureImages = {};
  for (const sprite of Object.keys(SPRITES) as Sprite[]) {
    const { rect, half } = SPRITES[sprite];
    const [x, y] = [Math.round(rect[0] * atlas.width), Math.round(rect[1] * atlas.height)];
    const [w, h] = [Math.round((rect[2] - rect[0]) * atlas.width), Math.round((rect[3] - rect[1]) * atlas.height)];
    const crop = document.createElement('canvas');
    crop.width = w;
    crop.height = h;
    const context = crop.getContext('2d')!;
    context.drawImage(atlas, x, y, w, h, 0, 0, w, h);
    // Solid enough to paint: the 911's shadow on the ground is left out.
    const { data } = context.getImageData(0, 0, w, h);
    let [left, top, right, bottom] = [w, h, 0, 0];
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        if (data[(py * w + px) * 4 + 3]! < 180) continue;
        left = Math.min(left, px);
        right = Math.max(right, px + 1);
        top = Math.min(top, py);
        bottom = Math.max(bottom, py + 1);
      }
    }
    const perMm = w / (half[0] * 2);
    out[sprite] = {
      href: crop.toDataURL('image/png'),
      half,
      bounds: { left: left / perMm - half[0], top: top / perMm - half[1], right: right / perMm - half[0], bottom: bottom / perMm - half[1] },
    };
  }
  return out;
}

// The sheets that cover the canvas at full size, in millimetres on the canvas, centred over it.
function sheetsFor(scale: number, paper: Paper) {
  const [width, height] = [PAPERS[paper][0] - MARGIN * 2, PAPERS[paper][1] - MARGIN * 2 - 1];
  const [canvasWidth, canvasHeight] = [CANVAS.width * scale, CANVAS.height * scale];
  const columns = Math.ceil((canvasWidth - OVERLAP) / (width - OVERLAP));
  const rows = Math.ceil((canvasHeight - OVERLAP) / (height - OVERLAP));
  const left = (canvasWidth - (columns * (width - OVERLAP) + OVERLAP)) / 2;
  const top = (canvasHeight - (rows * (height - OVERLAP) + OVERLAP)) / 2;
  return {
    width,
    height,
    columns,
    rows,
    sheets: Array.from({ length: rows * columns }, (_, index) => {
      const [row, column] = [Math.floor(index / columns), index % columns];
      return { row, column, x: left + column * (width - OVERLAP), y: top + row * (height - OVERLAP) };
    }),
  };
}

export default function StelvioTemplate() {
  const [seed, setSeed] = useState<number | null>(null);
  const [size, setSize] = useState(2);
  // Which stroke is on the easel, or null for the finished painting.
  const [position, setPosition] = useState<number | null>(null);
  const [background, setBackground] = useState<Background>('painting');
  const [layers, setLayers] = useState<Record<Layer, boolean>>({ grid: true, guides: false, strokes: true });
  const [paper, setPaper] = useState<Paper>('A4');
  const [status, setStatus] = useState<Status>('loading');
  const [images, setImages] = useState<FigureImages>({});
  const [seedField, setSeedField] = useState('');
  const host = useRef<HTMLDivElement>(null);
  const easel = useRef<HTMLDivElement>(null);
  const file = useRef<SVGSVGElement>(null);
  const painting = useRef<Painting | null>(null);

  const plan = useMemo(() => {
    if (seed === null) return null;
    const strokes = compose(seed);
    const shapes = strokes.map((stroke) => (!isPaint(stroke) ? null : stroke.pencil ? path(centreline(stroke).points) : path(outline(stroke), true)));
    const parts = new Map<Part, number[]>(PARTS.map(({ part }) => [part, []]));
    strokes.forEach((stroke, index) => parts.get(stroke.part)!.push(index));
    return { strokes, shapes, parts, lines: guides(strokes), paints: paints(strokes) };
  }, [seed]);

  const scale = SIZES[size]!.scale;
  const total = plan?.strokes.length ?? 0;
  const current = position ?? total;
  const stroke = plan && current < total ? plan.strokes[current]! : null;
  const partIndices = stroke ? plan!.parts.get(stroke.part)! : [];

  // One painting, from ?seed= or new, and the canvas this visitor last chose. The number goes into the address, so
  // the page can be bookmarked and comes back to the same painting.
  function choose(next: number) {
    setSeed(next);
    setSeedField(String(next));
    const remembered = Number.parseInt(load(String(next)) ?? '', 10);
    setPosition(Number.isNaN(remembered) ? null : remembered);
    const url = new URL(window.location.href);
    url.searchParams.set('seed', String(next));
    window.history.replaceState(null, '', url);
  }

  useEffect(() => {
    const given = Number.parseInt(new URLSearchParams(window.location.search).get('seed') ?? '', 10);
    choose(Number.isNaN(given) ? randomSeed() : given);
    const sized = Number.parseInt(load('size') ?? '', 10);
    if (sized >= 0 && sized < SIZES.length) setSize(sized);
    cutFigures()
      .then(setImages)
      .catch((error: unknown) => console.error(error));
  }, []);

  // Remembers where the painter got to, so the page opens there again tomorrow.
  useEffect(() => {
    if (seed !== null) store(String(seed), position === null ? '' : String(position));
  }, [seed, position]);

  // The painting so far, in relief, with the whole canvas always in view.
  useEffect(() => {
    if (seed === null) return;
    const container = host.current!;
    const canvas = document.createElement('canvas');
    container.append(canvas);
    let cancelled = false;
    let created: Painting | undefined;
    setStatus('loading');
    import('../stelvio/painting')
      .then(({ createPainting }) => {
        if (cancelled) return;
        created = createPainting(canvas, seed, { onTime: () => {}, onState: () => {} }, { whole: true });
        painting.current = created;
        setStatus('ready');
      })
      .catch((error: unknown) => {
        console.error(error);
        if (!cancelled) setStatus('failed');
      });
    return () => {
      cancelled = true;
      created?.dispose();
      painting.current = null;
      canvas.remove();
    };
  }, [seed]);

  useEffect(() => {
    if (status !== 'ready' || !plan) return;
    painting.current?.seek(current < total ? plan.strokes[current]!.end : DURATION);
  }, [status, plan, current, total]);

  const go = (to: number) => setPosition(to >= total ? null : Math.max(0, to));
  // On from wherever the easel is by then, so quick clicks each count.
  const step = (by: number) =>
    setPosition((at) => {
      const next = (at ?? total) + by;
      return next >= total ? null : Math.max(0, next);
    });

  // The arrow keys step through the strokes, unless they are needed where the focus is.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || !(event.target instanceof HTMLElement)) return;
      if (event.target.closest('input, select, textarea')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      step(event.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function chooseSize(index: number) {
    setSize(index);
    store('size', String(index));
  }

  function commitSeed() {
    const next = Number.parseInt(seedField, 10);
    if (!Number.isNaN(next) && next >= 0 && next !== seed) choose(next);
    else setSeedField(seed === null ? '' : String(seed));
  }

  // The guide lines and the grid at full size, as an SVG for a print shop. Lines are a pixel wide on screen, which
  // means nothing on paper, so here they are set in millimetres.
  function download() {
    const svg = file.current!.cloneNode(true) as SVGSVGElement;
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.setAttribute('width', `${CANVAS.width * scale}mm`);
    svg.setAttribute('height', `${CANVAS.height * scale}mm`);
    svg.removeAttribute('class');
    svg.querySelectorAll('[vector-effect]').forEach((element) => {
      element.removeAttribute('vector-effect');
      const mm = (value: string) => String((Number(value) * 0.3) / scale);
      const width = element.getAttribute('stroke-width');
      if (width) element.setAttribute('stroke-width', mm(width));
      const dashes = element.getAttribute('stroke-dasharray');
      if (dashes) element.setAttribute('stroke-dasharray', dashes.split(' ').map(mm).join(' '));
    });
    save(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }), `stelvio-${seed}-${SIZES[size]!.name.replace(/ /g, '')}.svg`);
  }

  // The finished painting, whichever stroke is on the easel.
  async function savePicture() {
    const shown = painting.current;
    if (!shown) return;
    shown.seek(DURATION);
    const blob = shown.snapshot();
    shown.seek(stroke ? stroke.end : DURATION);
    save(await blob, `stelvio-${seed}.png`);
  }

  const sheets = sheetsFor(scale, paper);
  const totalPaint = plan?.paints.reduce((sum, paint) => sum + paint.volume, 0) ?? 0;
  // Lettering on paper, in millimetres whatever the size of the canvas.
  const lettering = (mm: number) => mm / scale;

  return (
    <PageLayout>
      <article className="template">
        <header className="template__intro">
          <a className="back" href={seed === null ? '/stelvio/' : `/stelvio/?seed=${seed}`}>
            <ArrowLeft />
            The painting
          </a>
          <h1>Paint the Stelvio</h1>
          <p className="lede">
            One painting of the pass, laid out to paint again by hand on a real canvas: the lines to draw first, every stroke in the order it goes on with its colour, size and
            direction, and the paint to mix for it.
          </p>
          <div className="template__choice">
            <label>
              <span>Painting no.</span>
              <input
                type="number"
                min={0}
                inputMode="numeric"
                value={seedField}
                onChange={(event) => setSeedField(event.target.value)}
                onBlur={commitSeed}
                onKeyDown={(event) => event.key === 'Enter' && commitSeed()}
              />
            </label>
            <button type="button" className="button" onClick={() => choose(randomSeed())}>
              Another painting
            </button>
            <label>
              <span>Canvas</span>
              <select value={size} onChange={(event) => chooseSize(Number(event.target.value))}>
                {SIZES.map((item, index) => (
                  <option key={item.name} value={index}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </header>

        <section className="template__bench" aria-label="The painting, stroke by stroke">
          <div className={`template__easel template__easel--${background}`} ref={easel}>
            <div className="template__gl" ref={host} role="img" aria-label="The painting up to the stroke on the easel" />
            {plan && (
              <svg className="template__layers" viewBox={`0 0 ${CANVAS.width} ${CANVAS.height}`} preserveAspectRatio="none" aria-hidden="true">
                {background === 'flat' && <FlatColours strokes={plan.strokes} shapes={plan.shapes} upTo={current + 1} images={images} />}
                {layers.grid && <Grid text={22} />}
                {layers.guides && <GuideLines guides={plan.lines} text={14} />}
                {layers.guides && background === 'blank' && <Figures strokes={plan.strokes} images={images} />}
                {layers.strokes && stroke && <StrokeMap strokes={plan.strokes} shapes={plan.shapes} current={current} text={16} images={images} />}
              </svg>
            )}
            {status === 'failed' && background === 'painting' && <p className="template__status">The painting needs WebGL 2. Flat colour shows the same strokes without it.</p>}
          </div>

          <div className="template__panel">
            <div className="template__view">
              <div className="template__segments" role="group" aria-label="Under the lines">
                {BACKGROUNDS.map(({ value, label }) => (
                  <button key={value} type="button" aria-pressed={background === value} onClick={() => setBackground(value)}>
                    {label}
                  </button>
                ))}
              </div>
              <div className="template__segments" role="group" aria-label="Over the painting">
                {LAYERS.map(({ value, label }) => (
                  <button key={value} type="button" aria-pressed={layers[value]} onClick={() => setLayers((shown) => ({ ...shown, [value]: !shown[value] }))}>
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="template__stepper">
              <button type="button" className="button" aria-label="Previous stroke" disabled={!plan || current === 0} onClick={() => step(-1)}>
                <ArrowLeft />
              </button>
              <p>
                {stroke ? (
                  <>
                    Stroke <strong>{current + 1}</strong> of {total}
                  </>
                ) : (
                  <>Finished, {total} strokes</>
                )}
              </p>
              <button type="button" className="button" aria-label="Next stroke" disabled={!plan || current >= total} onClick={() => step(1)}>
                <ArrowRight />
              </button>
            </div>
            <input
              className="template__scrubber"
              type="range"
              min={0}
              max={total}
              value={current}
              disabled={!plan}
              aria-label="Stroke"
              aria-valuetext={stroke ? `Stroke ${current + 1} of ${total}` : 'Finished'}
              style={{ '--progress': total ? current / total : 0 } as CSSProperties}
              onChange={(event) => go(Number(event.target.value))}
            />

            {plan && stroke && <StrokeCard stroke={stroke} index={current} part={partIndices} scale={scale} images={images} />}
            {plan && !stroke && (
              <div className="template__card">
                <p className="template__card-title">The finished painting</p>
                <p>
                  {total} strokes in {PARTS.length} parts, far to near, the figures last. Step through them with the arrows, or the arrow keys, and the canvas shows the
                  painting up to each one, with its outline and the way the tool goes.
                </p>
                <button type="button" className="button button--solid" onClick={() => go(0)}>
                  Start with the sketch
                  <ArrowRight />
                </button>
              </div>
            )}

            <ol className="template__parts">
              {PARTS.map(({ part, title }, index) => {
                const list = plan?.parts.get(part) ?? [];
                const at = stroke?.part === part;
                const done = list.length > 0 && list[list.length - 1]! < current;
                return (
                  <li key={part} aria-current={at ? 'step' : undefined} className={done ? 'is-done' : undefined}>
                    <button type="button" disabled={!plan} onClick={() => go(list[0] ?? 0)}>
                      <span className="template__number">{index + 1}</span>
                      {title}
                      <span className="template__count">{list.length}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {plan && (
          <>
            <figure className="template__overview">
              <svg viewBox={`0 0 ${CANVAS.width} ${CANVAS.height}`} color="#2b2b30">
                <rect width={CANVAS.width} height={CANVAS.height} fill="#f1efe8" />
                <FlatColours strokes={plan.strokes} shapes={plan.shapes} upTo={total} images={images} />
                <Grid text={22} />
              </svg>
              <figcaption>
                Stelvio no. {seed}, on a {SIZES[size]!.name} canvas. The grid is {length(100 * scale)} square.
              </figcaption>
            </figure>

            <section className="template__section">
              <h2>The order of work</h2>
              <ol className="template__steps">
                {PARTS.map(({ part, title, how }, index) => (
                  <li key={part}>
                    <h3>
                      <span>{index + 1}</span>
                      {title}
                    </h3>
                    <p className="template__facts">{partFacts(plan.strokes, plan.parts.get(part)!, scale)}</p>
                    <p>{how}</p>
                  </li>
                ))}
              </ol>
            </section>

            <section className="template__section">
              <h2>Paint</h2>
              <p className="template__note">
                About <strong>{millilitres(totalPaint * scale ** 3)}</strong> of heavy body acrylic for a {SIZES[size]!.name} canvas: enough to lay it on as thick as the painting
                does, with half as much again for what the knife scrapes off and what is left on the palette. The road and the walls can be mostly modelling paste, painted once
                it is dry. Mix each family as a base, then split it for the shades beside it.
              </p>
              <ul className="template__paints">
                {plan.paints.map(({ family, area, volume }) => (
                  <li key={family.name}>
                    <div className="template__swatches">
                      {family.colours.map((color) => (
                        <span key={hex(color)} style={{ background: hex(color) }} title={hex(color)} />
                      ))}
                      {family.streaks.map((color) => (
                        <span key={hex(color)} className="is-streak" style={{ background: hex(color) }} title={`${hex(color)}, streaked through`} />
                      ))}
                    </div>
                    <h3>{family.name}</h3>
                    <p className="template__amount">
                      {millilitres(volume * scale ** 3)}
                      <span>{Math.max(1, Math.round((area / (CANVAS.width * CANVAS.height)) * 100))}% of the canvas</span>
                    </p>
                    <p>{family.mix}</p>
                    <p className="template__hex">{[...family.colours, ...family.streaks].map(hex).join(' ')}</p>
                  </li>
                ))}
              </ul>
            </section>

            <section className="template__section">
              <h2>Figures</h2>
              <ul className="template__figures">
                {plan.strokes.filter((item) => item.type === 'miniature').map((figure) => {
                  const image = images[figure.sprite];
                  const about = FIGURES[figure.sprite];
                  const k = figure.scale * scale;
                  const [width, height] = image ? [(image.bounds.right - image.bounds.left) * k, (image.bounds.bottom - image.bounds.top) * k] : [0, 0];
                  const ratio = about.length && width ? about.length / width : null;
                  const model = ratio && MODEL_SCALES.reduce((best, item) => (Math.abs(Math.log(item[1] / ratio)) < Math.abs(Math.log(best[1] / ratio)) ? item : best));
                  return (
                    <li key={figure.sprite}>
                      <div className="template__figure" style={{ background: about.ground }}>
                        {image && <img src={image.href} alt="" />}
                      </div>
                      <h3>{about.name}</h3>
                      <p>{about.note}</p>
                      {image && (
                        <dl>
                          <dt>Size</dt>
                          <dd>
                            {millimetres(width)} × {millimetres(height)}
                          </dd>
                          <dt>Where</dt>
                          <dd>{where(figure.at, scale)}</dd>
                          {ratio && model && (
                            <>
                              <dt>Scale</dt>
                              <dd>
                                About 1:{Math.round(ratio / 5) * 5}, nearest to {model[0]} (1:{model[1]}) for model figures
                              </dd>
                            </>
                          )}
                        </dl>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="template__section template__transfer">
              <h2>Onto the canvas</h2>
              <div className="template__ways">
                <div>
                  <h3>With the grid</h3>
                  <p>
                    Draw the grid on the canvas in pencil, {length(100 * scale)} square, columns A to H from the left and rows 1 to 10 from the top, and copy the guide lines
                    one square at a time.
                  </p>
                </div>
                <div>
                  <h3>From printed sheets</h3>
                  <p>
                    The guide lines at full size on {sheets.sheets.length} sheets of {paper}. Print at 100 %, not fitted to the page; lay each sheet’s top and left
                    edge on the dashed lines of the one before, tape them together, and trace through graphite paper.
                  </p>
                  <div className="template__actions">
                    <select value={paper} onChange={(event) => setPaper(event.target.value as Paper)} aria-label="Paper">
                      {Object.keys(PAPERS).map((name) => (
                        <option key={name}>{name}</option>
                      ))}
                    </select>
                    <button type="button" className="button button--solid" onClick={() => window.print()}>
                      Print the template
                    </button>
                  </div>
                </div>
                <div>
                  <h3>In one piece</h3>
                  <p>The guide lines as one full-size file, for a print shop to plot on a single sheet, or for a projector.</p>
                  <div className="template__actions">
                    <button type="button" className="button" disabled={!images.car} onClick={download}>
                      Download the SVG
                    </button>
                    <button type="button" className="button" onClick={() => easel.current?.requestFullscreen?.().catch(() => {})}>
                      Full screen
                    </button>
                  </div>
                </div>
                <div>
                  <h3>To keep by the easel</h3>
                  <p>The finished painting as a picture, to check the colours and the relief against while you paint.</p>
                  <div className="template__actions">
                    <button type="button" className="button" disabled={status !== 'ready'} onClick={savePicture}>
                      Save the picture
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <p className="template__credit">
              The 911 is traced from a model by Márcio Meireles, licensed <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a>, so a painting
              made from this template is for keeping, not for selling.
            </p>

            {/* The guide lines at full size, for the file to download. */}
            <svg ref={file} className="template__file" viewBox={`0 0 ${CANVAS.width} ${CANVAS.height}`} color="#2b2b30">
              <rect width={CANVAS.width} height={CANVAS.height} fill="#fff" stroke="currentColor" strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <Grid text={lettering(5)} cells />
              <GuideLines guides={plan.lines} text={lettering(5)} />
              <Figures strokes={plan.strokes} images={images} />
            </svg>

            <div className="template__sheets">
              <style>{`@page { size: ${paper === 'Letter' ? 'letter' : paper} portrait; margin: ${MARGIN}mm; }`}</style>
              {sheets.sheets.map(({ row, column, x, y }, index) => (
                <svg
                  key={index}
                  className="template__sheet"
                  width={`${sheets.width}mm`}
                  height={`${sheets.height}mm`}
                  viewBox={`${x / scale} ${y / scale} ${sheets.width / scale} ${sheets.height / scale}`}
                  color="#2b2b30"
                >
                  <rect width={CANVAS.width} height={CANVAS.height} fill="none" stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                  <Grid text={lettering(5)} cells />
                  <GuideLines guides={plan.lines} text={lettering(4)} />
                  <Figures strokes={plan.strokes} images={images} />
                  {/* Where the next sheet to the right and the next one down start: grey, and dashed longer than any guide line. */}
                  <g fill="none" stroke="#9a9a9a" strokeWidth={1} strokeDasharray="16 5" vectorEffect="non-scaling-stroke">
                    {column < sheets.columns - 1 && <path d={`M${(x + sheets.width - OVERLAP) / scale} ${y / scale}v${sheets.height / scale}`} vectorEffect="non-scaling-stroke" />}
                    {row < sheets.rows - 1 && <path d={`M${x / scale} ${(y + sheets.height - OVERLAP) / scale}h${sheets.width / scale}`} vectorEffect="non-scaling-stroke" />}
                  </g>
                  <text x={(x + 3) / scale} y={(y + sheets.height - 3) / scale} fontSize={lettering(3)} fill="currentColor" fontFamily="Archivo Variable, Arial, sans-serif">
                    Stelvio no. {seed}, {SIZES[size]!.name}: sheet {index + 1} of {sheets.sheets.length}, row {row + 1}, column {column + 1}
                  </text>
                </svg>
              ))}
            </div>
          </>
        )}
      </article>
    </PageLayout>
  );
}

// How many strokes a part has, how wide and how thick, on the chosen canvas.
function partFacts(strokes: Stroke[], indices: number[], scale: number) {
  const list = indices.map((index) => strokes[index]!);
  const painted = list.filter((stroke): stroke is PaintStroke => isPaint(stroke) && !stroke.pencil);
  if (painted.length === 0) return list[0]?.type === 'miniature' ? `${list.length} figures` : `${list.length} pencil lines`;
  const measures = painted.map(measure);
  const across = sizes(Math.min(...measures.map((item) => item.narrowest)) * scale, Math.max(...measures.map((item) => item.widest)) * scale);
  const thick = sizes(Math.min(...painted.map((item) => item.thickness)) * scale, Math.max(...painted.map((item) => item.thickness)) * scale, millimetres);
  const count = painted.length === 1 ? 'One stroke' : `${painted.length} strokes`;
  return `${count}, ${across} ${painted[0]!.stones ? 'tall' : 'wide'}, ${thick} thick`;
}

function StrokeCard({ stroke, index, part, scale, images }: { stroke: Stroke; index: number; part: number[]; scale: number; images: FigureImages }) {
  const order = part.indexOf(index);
  const meta = PARTS.find((item) => item.part === stroke.part)!;
  const title = (
    <p className="template__card-title">
      {meta.title}
      <span>
        {order + 1} of {part.length}
      </span>
    </p>
  );

  if (stroke.type === 'miniature') {
    const about = FIGURES[stroke.sprite];
    const image = images[stroke.sprite];
    const k = stroke.scale * scale;
    return (
      <div className="template__card">
        {title}
        <p>
          <strong>{about.name}.</strong> {about.note}
        </p>
        <dl>
          <dt>Where</dt>
          <dd>{where(stroke.at, scale)}</dd>
          {image && (
            <>
              <dt>Size</dt>
              <dd>
                {millimetres((image.bounds.right - image.bounds.left) * k)} × {millimetres((image.bounds.bottom - image.bounds.top) * k)}
              </dd>
            </>
          )}
        </dl>
        <p className="template__how">{meta.how}</p>
      </div>
    );
  }

  const { from, to, narrowest, widest, length: distance } = measure(stroke);
  const family = familyOf(stroke);
  const tall = stroke.stones !== undefined;
  return (
    <div className="template__card">
      {title}
      {stroke.pencil ? (
        <p>{PENCIL_LINES[order] ?? 'A pencil line.'}</p>
      ) : (
        <div className="template__colour">
          <span style={{ background: hex(stroke.color) }} />
          <span className="is-streak" style={{ background: hex(stroke.streak) }} />
          <p>
            <strong>{family?.name}</strong> {hex(stroke.color)}
            <br />
            {stroke.blocks ? 'every other block' : 'streaked with'} {hex(stroke.streak)}
          </p>
        </div>
      )}
      <dl>
        <dt>Lands</dt>
        <dd>{where(from, scale)}</dd>
        <dt>Lifts</dt>
        <dd>{where(to, scale)}</dd>
        <dt>Goes</dt>
        <dd>{heading(from, to)}</dd>
        <dt>Length</dt>
        <dd>{length(distance * scale)}</dd>
        {!stroke.pencil && (
          <>
            <dt>{tall ? 'Height' : 'Width'}</dt>
            <dd>{widest / narrowest > 1.4 ? sizes(narrowest * scale, widest * scale) : length(widest * scale)}</dd>
            <dt>Paint</dt>
            <dd>{millimetres(stroke.thickness * scale)} thick</dd>
          </>
        )}
        {stroke.blocks && (
          <>
            <dt>Blocks</dt>
            <dd>{millimetres(stroke.blocks * scale)} long</dd>
          </>
        )}
      </dl>
      <p className="template__how">{meta.how}</p>
    </div>
  );
}
