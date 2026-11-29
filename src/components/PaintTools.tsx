import type { Ref } from 'react';
import { MOUNTAIN_OUTLINE } from '../stelvio/composition';

// The painter's tools, drawn over the canvas in its own millimetres and moved by src/stelvio/painting.ts. Each one's
// working end is at the origin. The knife is drawn at unit size and scaled to the stroke, with the direction of the
// stroke along +x; the pencil and the fine brush are life size and keep the angle of the hand. The paver and the
// roller that lay the road are drawn the same way as the knife, a unit being half the road's width, and drive on the
// canvas rather than over it, so they stop at its edge and go out of sight behind the skyline. Shapes marked
// data-paint take the colour of the paint.
// The augers' flights, and the treads across the paver's tracks.
const AUGERS = Array.from({ length: 12 }, (_, i) => `M0.4 ${(-0.9 + i * 0.16).toFixed(2)} l0.12 0.07`).join(' ');
const TREADS = Array.from({ length: 15 }, (_, i) => {
  const x = (0.58 + i * 0.093).toFixed(3);
  return `M${x} -0.98 V-0.78 M${x} 0.78 V0.98`;
}).join(' ');

export default function PaintTools({ ref }: { ref: Ref<SVGSVGElement> }) {
  return (
    <svg ref={ref} className="painting__tools" viewBox="0 0 800 1000" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <filter id="stelvio-shadow" primitiveUnits="objectBoundingBox" x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="0 0 0 0 0.04  0 0 0 0 0.04  0 0 0 0 0.05  0 0 0 1 0" />
          <feGaussianBlur stdDeviation="0.012" />
        </filter>
        <linearGradient id="stelvio-steel" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8d949b" />
          <stop offset="0.55" stopColor="#d5dade" />
          <stop offset="1" stopColor="#f2f4f5" />
        </linearGradient>
        <linearGradient id="stelvio-ferrule" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f1f2f2" />
          <stop offset="0.5" stopColor="#b9bdc1" />
          <stop offset="1" stopColor="#7c8287" />
        </linearGradient>
        <linearGradient id="stelvio-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b07a4b" />
          <stop offset="0.45" stopColor="#8c5a33" />
          <stop offset="1" stopColor="#5e3a20" />
        </linearGradient>
        <linearGradient id="stelvio-yellow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c28707" />
          <stop offset="0.22" stopColor="#f2b51b" />
          <stop offset="0.5" stopColor="#ffd350" />
          <stop offset="0.78" stopColor="#f2b51b" />
          <stop offset="1" stopColor="#c28707" />
        </linearGradient>
        <linearGradient id="stelvio-drum" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#5c6166" />
          <stop offset="0.5" stopColor="#e2e5e7" />
          <stop offset="1" stopColor="#5c6166" />
        </linearGradient>
        {/* The mountain, below the skyline: the paver and the roller go out of sight over the pass. */}
        <clipPath id="stelvio-mountain">
          <path d={MOUNTAIN_OUTLINE} />
        </clipPath>

        <g id="stelvio-knife">
          <path d="M-0.02 0.9 L-0.16 1.12 L-0.34 1.22" fill="none" stroke="#9aa1a7" strokeWidth="0.07" strokeLinecap="round" />
          <g transform="translate(-0.34 1.22) rotate(118)">
            <path d="M0.2 -0.085 C0.6 -0.1 1.1 -0.115 1.45 -0.1 C1.56 -0.1 1.62 -0.05 1.62 0 C1.62 0.05 1.56 0.1 1.45 0.1 C1.1 0.115 0.6 0.1 0.2 0.085 Z" fill="url(#stelvio-wood)" />
            <path d="M0.3 -0.045 L1.42 -0.05" stroke="rgb(255 236 214 / 0.3)" strokeWidth="0.025" strokeLinecap="round" />
            <rect x="-0.02" y="-0.075" width="0.24" height="0.15" rx="0.02" fill="#b8914a" />
          </g>
          <path d="M0.03 -1.06 C0.06 -0.4 0.06 0.4 0.03 0.9 C-0.1 0.93 -0.28 0.78 -0.36 0.52 C-0.32 0 -0.14 -0.62 0.03 -1.06 Z" fill="url(#stelvio-steel)" stroke="#6f767d" strokeWidth="0.012" />
          <path data-paint d="M0.035 -0.98 C0.06 -0.35 0.06 0.35 0.035 0.84 C-0.04 0.8 -0.1 0.55 -0.12 0.3 C-0.11 -0.15 -0.06 -0.6 0.035 -0.98 Z" />
        </g>

        {/* An asphalt paver from above: the screed at the back, spreading the road as wide as it is, the augers in
            front of it, then the tracks, the deck under its roof, and the hopper full of asphalt at the front. */}
        <g id="stelvio-paver">
          <path d="M0.36 -0.97 L0.95 -0.86 M0.36 0.97 L0.95 0.86" stroke="#6d5a1c" strokeWidth="0.05" />
          <rect x="0" y="-1.04" width="0.36" height="2.08" rx="0.03" fill="url(#stelvio-yellow)" />
          <rect x="0" y="-1" width="0.09" height="2" fill="#55595e" />
          <rect x="-0.02" y="-1.1" width="0.5" height="0.07" rx="0.02" fill="#3b3e42" />
          <rect x="-0.02" y="1.03" width="0.5" height="0.07" rx="0.02" fill="#3b3e42" />
          <rect data-paint x="0.36" y="-0.98" width="0.2" height="1.96" />
          <path d={AUGERS} stroke="#9a9da0" strokeWidth="0.03" strokeLinecap="round" />
          <rect x="0.52" y="-1" width="1.42" height="0.24" rx="0.1" fill="#25262a" />
          <rect x="0.52" y="0.76" width="1.42" height="0.24" rx="0.1" fill="#25262a" />
          <path d={TREADS} stroke="#4a4c51" strokeWidth="0.035" />
          <rect x="0.54" y="-0.77" width="1.32" height="1.54" rx="0.12" fill="url(#stelvio-yellow)" />
          <path d="M0.62 -0.5 V0.5 M0.68 -0.5 V0.5 M0.74 -0.5 V0.5 M0.8 -0.5 V0.5" stroke="#9a7006" strokeWidth="0.025" />
          <rect x="0.88" y="-0.66" width="0.62" height="1.32" rx="0.05" fill="#33363a" />
          <rect x="0.97" y="-0.62" width="0.54" height="1.2" rx="0.05" fill="rgb(0 0 0 / 0.35)" />
          <rect x="0.92" y="-0.66" width="0.54" height="1.18" rx="0.05" fill="#ffd862" stroke="#c99410" strokeWidth="0.025" />
          <circle cx="1.36" cy="-0.5" r="0.065" fill="#ff8a1a" />
          <circle cx="1.36" cy="-0.5" r="0.03" fill="#ffd2a1" />
          <path d="M1.86 -0.9 L2.47 -0.99 L2.47 0.99 L1.86 0.9 Z" fill="#e8a70f" />
          <path data-paint d="M1.92 -0.79 L2.41 -0.86 L2.41 0.86 L1.92 0.79 Z" />
          <path d="M2.02 -0.4 l0.06 0.04 M2.2 0.1 l0.07 -0.03 M2.12 0.45 l0.05 0.05 M2.3 -0.55 l0.06 0.02" stroke="rgb(255 255 255 / 0.2)" strokeWidth="0.04" strokeLinecap="round" />
          <rect x="2.47" y="-0.64" width="0.08" height="0.3" rx="0.03" fill="#1f2023" />
          <rect x="2.47" y="0.34" width="0.08" height="0.3" rx="0.03" fill="#1f2023" />
        </g>

        {/* A tandem roller from above: a steel drum at either end, and the driver's roof between them. */}
        <g id="stelvio-roller">
          <rect x="0.6" y="-0.72" width="0.42" height="1.44" rx="0.08" fill="url(#stelvio-drum)" />
          <rect x="-1.02" y="-0.72" width="0.42" height="1.44" rx="0.08" fill="url(#stelvio-drum)" />
          <path d="M0.56 -0.76 H1.06 M0.56 0.76 H1.06 M-1.06 -0.76 H-0.56 M-1.06 0.76 H-0.56" stroke="#d89a0c" strokeWidth="0.09" strokeLinecap="round" />
          <rect x="-0.64" y="-0.6" width="1.28" height="1.2" rx="0.14" fill="url(#stelvio-yellow)" />
          <path d="M-0.52 -0.4 V0.4 M-0.46 -0.4 V0.4 M-0.4 -0.4 V0.4" stroke="#9a7006" strokeWidth="0.025" />
          <rect x="-0.2" y="-0.46" width="0.6" height="0.98" rx="0.06" fill="rgb(0 0 0 / 0.3)" />
          <rect x="-0.24" y="-0.5" width="0.6" height="0.98" rx="0.06" fill="#2d3034" />
          <circle cx="0.06" cy="-0.01" r="0.06" fill="#ff8a1a" />
        </g>

        <g id="stelvio-pencil">
          <g transform="rotate(52)">
            <path d="M17 -3.5 L160 -3.5 L160 -1.2 L17 -1.2 Z" fill="#f6d360" />
            <path d="M17 -1.2 L160 -1.2 L160 1.2 L17 1.2 Z" fill="#eebf38" />
            <path d="M17 1.2 L160 1.2 L160 3.5 L17 3.5 Z" fill="#d3a128" />
            <path d="M4 -0.75 L17 -3.5 Q15.6 -2.3 17 -1.2 Q15.6 0 17 1.2 Q15.6 2.3 17 3.5 L4 0.75 Z" fill="#e6c79f" />
            <path d="M0 0 L4.2 -0.8 L4.2 0.8 Z" fill="#3b3b40" />
            <rect x="160" y="-3.6" width="10" height="7.2" fill="url(#stelvio-ferrule)" />
            <path d="M170 -3.5 L176 -3.5 Q178 -3.5 178 -1.5 L178 1.5 Q178 3.5 176 3.5 L170 3.5 Z" fill="#e59a92" />
          </g>
        </g>

        <g id="stelvio-detail">
          <g transform="rotate(58)">
            <path d="M26 -1.9 C60 -2.6 100 -2.4 150 -1.6 L186 -1.1 Q189 0 186 1.1 L150 1.6 C100 2.4 60 2.6 26 1.9 Z" fill="#1e1e22" />
            <path d="M30 -1.1 C70 -1.5 110 -1.3 182 -0.5" fill="none" stroke="rgb(255 255 255 / 0.22)" strokeWidth="0.5" strokeLinecap="round" />
            <path d="M10 -1.4 L26 -1.75 L26 1.75 L10 1.4 Z" fill="url(#stelvio-ferrule)" />
            <path data-paint d="M0 0 C2 -1.1 6 -1.45 10.5 -1.35 L10.5 1.35 C6 1.45 2 1.1 0 0 Z" />
          </g>
        </g>
      </defs>
      <g clipPath="url(#stelvio-mountain)">
        <use data-vehicle-shadow href="#stelvio-roller" filter="url(#stelvio-shadow)" style={{ display: 'none' }} />
        <use data-vehicle-shadow href="#stelvio-paver" filter="url(#stelvio-shadow)" style={{ display: 'none' }} />
        <use data-vehicle href="#stelvio-roller" style={{ display: 'none' }} />
        <use data-vehicle href="#stelvio-paver" style={{ display: 'none' }} />
      </g>
      <use data-shadow href="#stelvio-knife" filter="url(#stelvio-shadow)" style={{ display: 'none' }} />
      <use data-tool href="#stelvio-knife" style={{ display: 'none' }} />
    </svg>
  );
}
