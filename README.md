# be4th.com

Personal site of Juri Beforth. The start page is a scroll-driven ride: each section is a stage, and the rider moves along the route as you read. Posts, including the project write-ups, are written in Markdown and prerendered to static HTML.

```sh
npm install
npm run dev     # http://localhost:5173, rendered in the browser
npm run build   # prerendered site in dist/
npm run preview # serve dist/
npm run typecheck
npm run lint
```

## How it's built

- **TypeScript** throughout, checked by `npm run typecheck` and before every build. `tsconfig.app.json` covers the site in `src/`; `tsconfig.node.json` covers the Vite config, `plugins/` and `scripts/`, which Node 24 runs as `.ts` without a build step. Types shared by both, like the shape of a post, live in `src/types.ts`.
- **Content** lives in `content/posts/*.md`, with YAML frontmatter. `plugins/markdown.ts` turns each file into a module at build time: headings get anchors for the table of contents, and code blocks are highlighted with Shiki, so neither a Markdown parser nor a highlighter ships to the browser.
- **Routes** are defined once in `src/routes.ts`. Each page is its own chunk.
- **Prerendering:** `npm run build` builds the client, then a server bundle, then `scripts/prerender.ts` renders every route to `dist/<path>/index.html` and writes `sitemap.xml` and `robots.txt`. Each page's CSS and chunks are linked from the Vite manifest, and the browser hydrates the prerendered HTML.
- **Deploy:** pushing to `main` builds the site and publishes `dist/` to GitHub Pages at be4th.com (`.github/workflows/deploy.yml`). Pages serves the prerendered `404.html` for unknown paths. Old URLs get small pages that refresh to their new location, written by `scripts/prerender.ts` (`REDIRECTS`), because Pages can't send real redirects.
- **Activity graphs:** the start page shows GitHub contributions and Strava training per day for the past year. Every deploy, and a scheduled one every night, runs `scripts/fetch-activity.ts` before building, and the build ships the JSON as `/data/`. If fetching fails, nothing is deployed and the live site keeps its current data. Visitors only load those files from be4th.com; their browsers never contact GitHub or Strava. Both graphs share one scale, set by `ACTIVITY` in `src/site.ts`.

## The garage

`/garage/` is a 3D walkthrough of loading the bike onto the car, drawn with three.js in `src/garage/`. `scene.ts` runs the sequence as a function of time (`timeline.ts`), so it can be scrubbed as well as played. The bike (`bike.ts`) and the roof rack (`rack.ts`) are modelled in code; the rack is fitted to the car's roof at load time by casting rays onto it. A switch on the page turns the studio's lights off for night and the car's on: the headlights and the tail light's glow are lights fixed to the car in `car.ts`, and `studio.ts` dims the room. It starts at night if the visitor's system is in dark mode and by day if not, and follows the system until the visitor uses the switch. A second switch is the Christmas theme, a string of fairy lights on the bike's frame and fork (`fairylights.ts`); it starts on, and `CHRISTMAS` in `src/site.ts` takes the lights and the switch out of the build after the season. The page loads three.js and the model only in the browser, after the prerendered text. The sequence opens with the bike being put together: the bike needs nothing but the scene's script, so that can start while the car is still downloading, and the car rolls in once the bike is done. If the car is late, the sequence waits for it there.

The car is `public/models/911.glb`, adapted from [Porsche 911 992](https://sketchfab.com/3d-models/porsche-911-992-dd10a7e346a645af8ba80be48b604854) by Márcio Meireles, licensed [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), so it is credited on the page and must stay out of anything commercial. To rebuild it from the Sketchfab download:

```sh
npm install --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer
node scripts/models/build-911.mjs <downloaded .glb> public/models/911.glb
```

The last stage of that, `scripts/models/pack-911.mjs`, is what keeps the file small: the four wheels are one rim and one brake disc placed four times, positions are stored to a quarter of a millimetre, and only paint and glass keep finely graded normals.

How the page loads is measured rather than guessed: `npm run measure`, after a build, opens it in headless Chrome with a cold cache, once as a desktop and once as a phone on 4G, and reports the bytes received and the time until the sequence starts playing. `npm run measure -- --log "<what changed>"` appends the result to `docs/garage-loading.md`, which has a section for every change to the loading so far.

## The Stelvio painting

`/stelvio/` paints the hairpins of the Stelvio pass in thick paint, after Werner Bronkhorst, while you watch: a pencil sketch of the skyline and the road; the sky, the summits, the scree and the meadows with a palette knife, far to near; stone walls to hold the road up off the slope, then the road laid on top of them by a tiny paver with a roller behind it, up the ladder of hairpins and over the pass, a lay-by in gravel, and a parapet of whitewashed blocks round the outside of each hairpin; and last, with a fine brush, a cyclist, the 911 from the garage pulled over in the lay-by with the bike on its roof, and the hotels at the top of the pass. The slope is seen from below, so the bends, the road and the strokes get smaller towards the pass. The ladder is laid out the way the real one climbs the headwall above Trafoi: every leg climbs on its way across, so each pair closes in to a tight hairpin at one end and opens out at the other, and the road runs straight from one bend to the next, touching both, round bends barely wider inside than the road and built out wider than the legs. Nothing repeats, as on the real slope: the bends on each side stand out by their own amount, wandering in and out as the ladder climbs, each leg climbs at its own rate, and the bends differ in size and are turned a little this way or that. Most legs sag in the middle, following the hollow of the headwall, some wind round a rib on the way, and the gully they climb winds towards the saddle. `src/stelvio/composition.ts` lays out the road and every stroke, each with its moment on the clock, so the painting can be scrubbed like the garage. The skyline, the road, the colours and the clock are fixed, but the strokes are composed from a new seed on every visit, so each visitor gets their own painting of the same pass; `?seed=48` paints painting 48, the same every time. `painting.ts` draws the strokes in WebGL 2 into two targets, the paint's colour and its height in millimetres, and the lighting pass in `shaders.ts` lights the height from the top left, with shadows from the ridges and heaps. The walls' faces show under every edge of the road on the valley side; each hangs straight down the canvas, tallest under the hairpins and lower and uneven along the legs, laid in dry stone that only comes out when the view zooms in, and leans back from the grass up to the road so it turns from the light; the thick road on top, and the foot of the wall, throw their shadow down the slope. Finished strokes are kept, and only the strokes still going on are drawn each frame; going back, or zooming in on the figures, paints the canvas again from blank, which takes a frame. The tools over the canvas, and the paver and the roller on it, are SVG (`src/components/PaintTools.tsx`), and the figures are drawn once into an atlas (`miniatures.ts`): the cyclist from above, and the 911 and the hotels from the side, so the bike stands up on the roof. `?t=30` opens on that second, paused, and visitors who ask for less motion get the finished painting.

`/stelvio/template/?seed=48` lays painting 48 out to paint again by hand on a real canvas, from the same composition (`src/stelvio/template.ts`). Its easel steps through every stroke in the order it goes on, showing the painting up to it in WebGL with the whole canvas in view, or in flat colour, or blank, with a grid of 8 by 10 squares, the guide lines to transfer (the skyline, where the snow, the scree and the grass begin, the road's edges, the walls and the parapets), and the stroke's outline and the way it goes; beside it, where the stroke lands and lifts, how wide, long and thick it is, and its colours. Below are the order of work with how to do each part, the paint to mix in families of colours, with how much of each: the share of the canvas each stroke still shows on once the painting is finished, from a raster of 2 mm cells, times its thickness, with half as much again for what is scraped off; and the figures' sizes and scales. Every measure follows the canvas size chosen, in the 4:5 sizes canvases are sold in. Printing gives the overview and those sections, then the guide lines at full size on overlapping A4, A3 or Letter sheets; the same lines download as one full-size SVG, and go full screen for a projector. The page remembers in local storage, under `be4th:stelvio-template:<seed>`, which stroke each painting is at, and the canvas size under `be4th:stelvio-template:size`.

The 911 is traced from the garage's model, so it carries the same credit and stays out of anything commercial too: `node scripts/models/trace-911.ts` looks at `public/models/911.glb` square from its right side, keeps the nearest surface at every point, and writes the outline of each material, the paint in a few tones by which way it faces, as SVG paths to `src/stelvio/side911.ts`. It fits the roof rack the way the garage does, so the bike stands where it does there. Run it again whenever the model changes.

## The Advent calendar

`/adventskalender/` is Bocholt's town hall with 24 doors, in German. A door can be opened from its day in December, by the visitor's own clock, until the end of the month. Which doors have been opened is kept in local storage under `be4th:adventskalender:<year>` (`src/advent/calendar.ts`). What is behind them, with the sources shown below each fact, is in `src/advent/facts.ts`, the drawing of each story for children who can't read yet in `src/advent/drawings/`, and where each number hangs on the facade in `src/advent/townhall.ts`. On the dev server, `?tag=2026-12-05` shows the calendar on that day.

## Activity data

```sh
npm run fetch-activity  # writes .data/*.json, which dev and preview serve at /data/ and the build copies to dist/data/
```

Without Strava credentials it only fetches GitHub. To connect Strava:

1. Create an API app at <https://www.strava.com/settings/api> with the callback domain `localhost`.
2. Run `npm run strava-auth`, enter the app's client ID and secret, and approve in the browser tab that opens. It catches the redirect on `localhost:8723`, and with the [GitHub CLI](https://cli.github.com) signed in, stores the variable `STRAVA_CLIENT_ID` and the secrets `STRAVA_CLIENT_SECRET` and `STRAVA_REFRESH_TOKEN` in this repository. Without it, the script prints them to add by hand.
3. Run "Deploy website" from the Actions tab once instead of waiting for the night.

Only the hours per day are published, from all activity types. If Strava ever revokes the refresh token, deploys fail and the site keeps showing the last good data; run step 2 again.

## Adding a post

Create `content/posts/<slug>.md`:

```md
---
title: The headline
description: One or two sentences for search results and link previews.
summary: One line for lists on the site.
date: "2026-10-05"
tags: [macOS, Guide]
project: duophonic # optional, links the post to that project's write-up
image: /images/<slug>/og-image.jpg # optional, link preview image
---

Write Markdown here. `## Headings` show up in the table of contents.
```

It appears on the start page, the blog, the command palette and the sitemap automatically.

## Adding a project

A project is a post with a few extra fields. They give it a chapter on the start page, download and source buttons on its post, and app metadata for search engines:

```md
featured: 1 # order on the start page
kind: macOS app
year: 2025–26
tagline: One line under the title.
highlights:
  - Three short points for the start page
links: # any of live, source, download
  source: https://github.com/juri1212/<repo>
os: macOS 26.1 or later # optional, with category, for downloadable apps
category: UtilitiesApplication
```

See `content/posts/duophonic.md` for a full example. The first two projects get a stage on the start page; `ANCHORS` in `src/pages/Home.tsx` picks which stages.
