// Fetches the activity graphs on the start page and writes them to .data/ as JSON:
//   contributions.json  GitHub contributions per day, scraped from the public profile calendar
//   training.json       hours of Strava activity per day, all sport types
// Each is { updated, to, days: { 'YYYY-MM-DD': value } }, covering the year up to `to`. Days without activity are left out.
//   since.json          when the latest public commit and the latest Strava activity ended, for the counters on the start page
// Runs before every build in .github/workflows/deploy.yml, which ships .data/ as /data/ with the site.
// Strava is skipped until STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET and STRAVA_REFRESH_TOKEN are set (see scripts/strava-auth.ts).
// Any failure exits non-zero, so the workflow deploys nothing and the live site keeps its current data.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ActivityData, SinceData } from '../src/types.ts';

const GITHUB_USER = 'juri1212';
const TIME_ZONE = 'Europe/Berlin';
const out = join(dirname(fileURLToPath(import.meta.url)), '..', '.data');

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });

type Days = ActivityData['days'];

async function request(url: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`${init?.method ?? 'GET'} ${url.split('?')[0]}: HTTP ${response.status} ${await response.text()}`);
  return response;
}

const requestJson = async <T>(url: string, init?: RequestInit) => (await (await request(url, init)).json()) as T;

async function contributions(): Promise<Omit<ActivityData, 'updated'>> {
  const html = await (await request(`https://github.com/users/${GITHUB_USER}/contributions`)).text();
  // Each day is a <td data-date id> with a <tool-tip for=id> that reads "3 contributions on …" or "No contributions on …".
  const counts = new Map([...html.matchAll(/<tool-tip[^>]*for="([^"]+)"[^>]*>(\d+) contributions?/g)].map(([, id, count]) => [id, Number(count)]));
  const dates = [...html.matchAll(/<td[^>]*data-date="([\d-]+)"[^>]*id="([^"]+)"/g)];
  if (!dates.length) throw new Error('GitHub: no contribution days found, the calendar markup may have changed');
  const days: Days = {};
  for (const [, date, id] of dates) {
    const count = counts.get(id);
    if (count) days[date] = count;
  }
  return { to: dates.map(([, date]) => date).sort().at(-1)!, days };
}

// The contribution calendar only knows days, so the time of the latest commit comes from the commit search.
// It sees public repositories only.
async function lastCommit(): Promise<string> {
  const url = `https://api.github.com/search/commits?q=author:${GITHUB_USER}&sort=author-date&order=desc&per_page=1`;
  const { items } = await requestJson<{ items: { commit: { author: { date: string } } }[] }>(url, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!items.length) throw new Error(`GitHub: no commits found for ${GITHUB_USER}`);
  return new Date(items[0].commit.author.date).toISOString();
}

interface StravaCredentials {
  STRAVA_CLIENT_ID: string;
  STRAVA_CLIENT_SECRET: string;
  STRAVA_REFRESH_TOKEN: string;
}

// The fields used from https://developers.strava.com/docs/reference/#api-Activities-getLoggedInAthleteActivities
interface StravaActivity {
  start_date: string;
  start_date_local: string;
  moving_time: number;
  elapsed_time: number;
}

type Training = Omit<ActivityData, 'updated'> & { lastEnded?: string };

async function training({ STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, STRAVA_REFRESH_TOKEN }: StravaCredentials): Promise<Training> {
  const token = await requestJson<{ access_token: string; refresh_token: string }>('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: STRAVA_CLIENT_ID,
      client_secret: STRAVA_CLIENT_SECRET,
      grant_type: 'refresh_token',
      refresh_token: STRAVA_REFRESH_TOKEN,
    }),
  });
  if (token.refresh_token !== STRAVA_REFRESH_TOKEN) {
    // Not stored automatically yet. If the old token stops working, run scripts/strava-auth.ts again.
    console.warn('Strava issued a new refresh token; update the STRAVA_REFRESH_TOKEN secret if the next run fails.');
  }

  const after = Math.floor(Date.now() / 1000) - 367 * 24 * 60 * 60;
  const days: Days = {};
  let lastEnded = 0;
  for (let page = 1; ; page++) {
    const url = `https://www.strava.com/api/v3/athlete/activities?after=${after}&per_page=200&page=${page}`;
    const activities = await requestJson<StravaActivity[]>(url, { headers: { Authorization: `Bearer ${token.access_token}` } });
    // start_date_local is the wall-clock time where the activity happened, so its date is the day it counts for.
    for (const { start_date, start_date_local, moving_time, elapsed_time } of activities) {
      const date = start_date_local.slice(0, 10);
      days[date] = (days[date] ?? 0) + moving_time / 3600;
      // start_date is UTC, so this is the moment the activity ended, pauses included.
      lastEnded = Math.max(lastEnded, Date.parse(start_date) + elapsed_time * 1000);
    }
    if (activities.length < 200) break;
  }
  for (const [date, hours] of Object.entries(days)) days[date] = Math.round(hours * 100) / 100;
  return { to: today(), days, ...(lastEnded && { lastEnded: new Date(lastEnded).toISOString() }) };
}

async function write(name: string, data: Omit<ActivityData, 'updated'>) {
  const file: ActivityData = { updated: new Date().toISOString(), to: data.to, days: data.days };
  await writeFile(join(out, name), JSON.stringify(file));
  console.log(`  wrote ${name}: ${Object.keys(data.days).length} active days up to ${data.to}`);
}

await mkdir(out, { recursive: true });
await write('contributions.json', await contributions());
const since: SinceData = { updated: new Date().toISOString(), commit: await lastCommit() };

const strava = ['STRAVA_CLIENT_ID', 'STRAVA_CLIENT_SECRET', 'STRAVA_REFRESH_TOKEN'] as const;
const hasStrava = (env: NodeJS.ProcessEnv): env is NodeJS.ProcessEnv & StravaCredentials => strava.every((name) => env[name]);
if (hasStrava(process.env)) {
  const { lastEnded, ...data } = await training(process.env);
  await write('training.json', data);
  since.activity = lastEnded;
} else console.warn(`  skipped training.json: set ${strava.join(', ')} to fetch it`);

await writeFile(join(out, 'since.json'), JSON.stringify(since));
console.log(`  wrote since.json: last commit ${since.commit}, last activity ${since.activity ?? 'unknown'}`);
