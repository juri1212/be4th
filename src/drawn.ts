import { useEffect } from 'react';

// Puts `data-drawn` on <html> while the page is fully drawn and nothing on it is on its way somewhere, so whatever takes
// a screenshot knows when: wait for `html[data-drawn]`. Loops that never end, like the twinkling lights, don't count.

const underway = new Set<object>();
// Goes up whenever something starts or ends, so an older wait knows it no longer counts.
let turn = 0;

// Says that something is moving or loading. Call what it returns once that has come to rest.
export function moving(): () => void {
  const token = {};
  underway.add(token);
  turn++;
  delete document.documentElement.dataset.drawn;
  return () => {
    if (underway.delete(token) && underway.size === 0) void settle();
  };
}

export function useMoving(active: boolean) {
  useEffect(() => (active ? moving() : undefined), [active]);
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

const inView = (element: Element) => {
  const { top, bottom, left, right } = element.getBoundingClientRect();
  return bottom > 0 && right > 0 && top < window.innerHeight && left < window.innerWidth;
};

// What the browser itself is still busy with: fades, fonts, and pictures in view.
function pending(): Promise<unknown>[] {
  const fades = document.getAnimations().filter((animation) => animation.playState === 'running' && animation.effect?.getComputedTiming().endTime !== Infinity);
  const pictures = [...document.images].filter((image) => !image.complete && inView(image));
  return [
    ...fades.map((animation) => animation.finished),
    ...pictures.map((image) => image.decode()),
    ...(document.fonts.status === 'loading' ? [document.fonts.ready] : []),
  ];
}

async function settle() {
  const mine = ++turn;
  if (document.readyState !== 'complete') await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
  while (mine === turn) {
    const { scrollY } = window;
    // One frame for React and the styles to catch up and start their fades, one for the result to be drawn.
    await nextFrame();
    await nextFrame();
    if (mine !== turn) return;
    const rest = pending();
    if (rest.length > 0) await Promise.allSettled(rest);
    else if (window.scrollY === scrollY) {
      document.documentElement.dataset.drawn = '';
      return;
    }
  }
}
