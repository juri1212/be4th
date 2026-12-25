See [README.md](README.md) for how the site is built and how to add content.

- `npm run dev` and `npm run preview` take the next free port. Use the URL they print: 5173 may be another worktree's site.
- `npm run build` also renders every page in Node, which the type check doesn't. There are no tests.
- For a screenshot, wait for `html[data-drawn]` (`src/drawn.ts`): everything has loaded and come to rest. Scenes only get there paused or finished, so open them at a second: `/garage/?t=20`, `/stelvio/?seed=48&t=99`, `/adventskalender/?tag=2026-12-05` (dev server only). Start page chapters have links: `/#work`, `/#<project slug>` from the second project on, `/#activity`.
- On the dev server, `__garage` and `__painting` drive the scenes from the console.
- `npm run measure` only times how `/garage/` loads. Run it alone, after a build.
