import { useEffect, useState } from 'react';
import { moving } from '../drawn';
import { LAST_PORSCHE_DRIVE } from '../site';
import type { SinceData } from '../types';

// The garage's "days without" board, like the safety sign on a workshop wall, with a number card hung on a hook for each count.
// Commit and workout times come from /data/since.json (refreshed nightly by .github/workflows/deploy.yml) and count on
// in the browser. The Porsche is a date set by hand. The prerendered page shows dashes: the counts depend on the
// visitor's clock, so they only appear once the page runs.

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const TIME_ZONE = 'Europe/Berlin';

interface Count {
  days: number;
  // Left out where only the day is known.
  hours?: number;
}

const plural = (value: number, word: string) => `${word}${value === 1 ? '' : 's'}`;

function elapsed(iso: string, now: number): Count {
  const ms = Math.max(0, now - Date.parse(iso));
  return { days: Math.floor(ms / DAY), hours: Math.floor(ms / HOUR) % 24 };
}

// Calendar days in Berlin between a date and now.
function daysSince(date: string, now: number): Count {
  const today = new Date(now).toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });
  return { days: Math.max(0, Math.round((Date.parse(today) - Date.parse(date)) / DAY)) };
}

// [fewer than this many days, quip]. The last entry covers everything beyond.
type Quips = [below: number, quip: string][];

interface Counter {
  key: string;
  label: string;
  quips: Quips;
  count: Count | null;
}

const quipFor = (quips: Quips, days: number) => (quips.find(([below]) => days < below) ?? quips.at(-1)!)[1];

// A card hung on the board. Keyed by its value, so a new number swings in like a freshly swapped card.
function Card({ value, unit, pad = false }: { value: number | null; unit: string; pad?: boolean }) {
  const text = value === null ? '–' : pad ? String(value).padStart(2, '0') : String(value);
  return (
    <span className="since__slot">
      <span key={text} className="since__card">
        {text}
      </span>
      <small>{unit}</small>
    </span>
  );
}

export default function SinceBoard() {
  const [data, setData] = useState<SinceData | null>(null);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const arrived = moving();
    fetch('/data/since.json')
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then((json: SinceData) => !cancelled && setData(json))
      .catch(() => {})
      .finally(arrived);
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 15 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const since = (iso?: string) => (now !== null && iso ? elapsed(iso, now) : null);
  const counters: Counter[] = [
    {
      key: 'commit',
      label: 'without a commit',
      count: since(data?.commit),
      quips: [
        [1, 'Shipping. Mind the sparks.'],
        [3, 'Probably out on the bike.'],
        [7, 'Writing a very long commit message.'],
        [Infinity, 'Possibly lost in a refactor.'],
      ],
    },
    {
      key: 'workout',
      label: 'without a workout',
      count: since(data?.activity),
      quips: [
        [1, 'Legs still filing a complaint.'],
        [3, 'Rest day. Allegedly.'],
        [7, 'The bike has started asking questions.'],
        [Infinity, 'Strava has sent a search party.'],
      ],
    },
    {
      key: 'porsche',
      label: 'without driving the Porsche',
      count: now === null ? null : daysSince(LAST_PORSCHE_DRIVE, now),
      quips: [
        [1, 'Engine still ticking as it cools.'],
        [7, 'Withdrawal: mild.'],
        [21, 'Withdrawal: severe.'],
        [Infinity, 'Battery is probably flat.'],
      ],
    },
  ];

  return (
    <section className="since" aria-labelledby="since-title">
      <div id="since-title" className="since__title">
        This garage has gone
      </div>
      <ul className="since__rows">
        {counters.map(({ key, label, quips, count }) => (
          <li key={key} className="since__row">
            <span className="since__cards">
              <Card value={count?.days ?? null} unit={plural(count?.days ?? 0, 'day')} />
              {key !== 'porsche' && <Card value={count?.hours ?? null} unit={plural(count?.hours ?? 0, 'hour')} pad />}
            </span>
            <span className="since__text">
              <strong>{label}</strong>
              <span>{count ? quipFor(quips, count.days) : ' '}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
