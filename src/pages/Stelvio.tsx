import { useEffect, useRef, useState, type CSSProperties } from 'react';
import PageLayout from '../components/PageLayout';
import PaintTools from '../components/PaintTools';
import { ArrowRight, Pause, Play } from '../components/icons';
import { DURATION, HAIRPIN_COUNT, STEPS } from '../stelvio/composition';
import type { Painting } from '../stelvio/painting';
import '../styles/stelvio.css';

type Status = 'loading' | 'ready' | 'failed';

const NUMBERS: Record<number, string> = { 10: 'ten', 11: 'eleven', 12: 'twelve', 13: 'thirteen', 14: 'fourteen' };

const FACTS = [
  {
    name: 'The pass',
    title: 'Passo dello Stelvio',
    facts: ['2,757 m, the highest paved pass in the Eastern Alps', 'Built by Austria between 1820 and 1825', 'On the border of Lombardy and South Tyrol, close to Switzerland'],
  },
  {
    name: 'The climb',
    title: '48 hairpins',
    facts: ['From Prad up through Trafoi, on the north side', 'Every bend is numbered, counting down to the top', `The canvas has room for ${NUMBERS[HAIRPIN_COUNT] ?? HAIRPIN_COUNT} of them`],
  },
  {
    name: 'The style',
    title: 'After Werner Bronkhorst',
    facts: ['Paint laid on thick, and left the way the knife leaves it', 'A landscape reduced to colour and relief', 'Tiny figures, painted last with a fine brush'],
  },
];

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export default function Stelvio() {
  const host = useRef<HTMLDivElement>(null);
  const tools = useRef<SVGSVGElement>(null);
  const painting = useRef<Painting | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [time, setTime] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [seed, setSeed] = useState<number | null>(null);

  useEffect(() => {
    const container = host.current!;
    // A canvas per run, so a remount never picks up the WebGL context the last run gave back.
    const canvas = document.createElement('canvas');
    container.append(canvas);
    let cancelled = false;
    let created: Painting | undefined;
    import('../stelvio/painting')
      .then(({ createPainting }) => {
        if (cancelled) return;
        const params = new URLSearchParams(window.location.search);
        // Each visit gets its own painting of the pass. ?seed=48 paints painting 48, the same every time.
        const seed = Number.parseInt(params.get('seed') ?? '', 10);
        created = createPainting(
          canvas,
          Number.isNaN(seed) ? Math.floor(Math.random() * 100_000) : seed,
          {
            onTime: (now, current) => {
              setTime(now);
              setStep(current);
            },
            onState: (state) => setPlaying(state.playing),
          },
          { tools: tools.current! },
        );
        painting.current = created;
        setSeed(created.seed);
        setStatus('ready');
        if (import.meta.env.DEV) Object.assign(window, { __painting: created });
        // ?t=12 opens on that second, paused. Visitors who ask for less motion get the finished painting.
        const start = Number(params.get('t'));
        if (start > 0) created.seek(start);
        else if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) created.seek(DURATION);
        else created.play();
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
  }, []);

  const ended = time >= DURATION;
  const toggle = () => (playing ? painting.current?.pause() : painting.current?.play());

  return (
    <PageLayout>
      <article className="stelvio">
        <section className={`easel easel--${status}`} aria-label="The Stelvio, painted stroke by stroke">
          <header className="easel__intro">
            <h1>Stelvio</h1>
            <p className="lede">The north ramp of the Stelvio pass, painted thick with a palette knife the way Werner Bronkhorst paints, down to the tiny figures on the road.</p>
          </header>

          <figure className="painting">
            <div className="painting__frame">
              <div className="painting__recess">
                <div className="painting__canvas">
                  <div
                    className="painting__gl"
                    ref={host}
                    role="img"
                    aria-label="A mountain pass in thick paint: two snowy summits against a blue sky, grey scree and green meadows below them, and a grey road zigzagging up a ladder of tight hairpins to the hotels in the saddle, held up off the slope on stone walls, with a cyclist on it and a green 911 pulled over in a lay-by, a pink bike on its roof."
                  />
                  {status === 'loading' && <p className="painting__status">Priming the canvas…</p>}
                  {status === 'failed' && <p className="painting__status">The painting needs WebGL 2, which this browser has switched off or doesn’t support.</p>}
                </div>
              </div>
              <PaintTools ref={tools} />
            </div>
          </figure>

          <div className="easel__panel">
            <div className="easel__controls">
              <button type="button" className="button button--solid" onClick={toggle} disabled={status !== 'ready'}>
                {playing ? <Pause /> : <Play />}
                {playing ? 'Pause' : ended ? 'Paint again' : 'Play'}
              </button>
              <p className="easel__clock">
                {clock(time)}
                <span> / {clock(DURATION)}</span>
              </p>
            </div>
            <input
              className="easel__scrubber"
              type="range"
              min={0}
              max={DURATION}
              step={0.01}
              value={time}
              disabled={status !== 'ready'}
              aria-label="Position in the painting"
              aria-valuetext={`${clock(time)}, ${STEPS[step]!.title}`}
              style={{ '--progress': time / DURATION } as CSSProperties}
              onChange={(event) => {
                painting.current?.pause();
                painting.current?.seek(Number(event.target.value));
              }}
            />
            <ol className="easel__steps">
              {STEPS.map((item, index) => (
                <li key={item.title} aria-current={index === step ? 'step' : undefined}>
                  <button type="button" disabled={status !== 'ready'} onClick={() => painting.current?.seek(item.from + 0.01)}>
                    <span className="easel__number">{index + 1}</span>
                    {item.title}
                  </button>
                  <p aria-live={index === step ? 'polite' : undefined}>{item.text}</p>
                </li>
              ))}
            </ol>
            <p className="easel__label">
              <span>Passo dello Stelvio, 2026{seed !== null && <>, no. {seed}</>}</span>
              <span>WebGL on canvas, 80 × 100 cm</span>
            </p>
            {/* Until the painting is composed the link has no number, and the template picks a painting of its own. */}
            <a className="link easel__template" href={seed === null ? '/stelvio/template/' : `/stelvio/template/?seed=${seed}`}>
              Paint this one yourself: the template
              <ArrowRight />
            </a>
          </div>
        </section>

        <section className="facts" aria-label="About the pass and the painting">
          {FACTS.map((fact) => (
            <div key={fact.name}>
              <h2>{fact.name}</h2>
              <p className="facts__title">{fact.title}</p>
              <ul>
                {fact.facts.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <p className="stelvio__credit">
          Nothing here is a photograph or a video. Every stroke is drawn as it happens in WebGL, with a colour and a height in millimetres, and the light and shadow
          come from the height. The style is borrowed from Werner Bronkhorst’s paintings; the strokes and the composition are made for this page. The 911 is traced from
          the garage’s model, adapted from <a href="https://sketchfab.com/3d-models/porsche-911-992-dd10a7e346a645af8ba80be48b604854">Porsche 911 992</a> by Márcio
          Meireles, licensed <a href="https://creativecommons.org/licenses/by-nc/4.0/">CC BY-NC 4.0</a>.
        </p>
      </article>
    </PageLayout>
  );
}
