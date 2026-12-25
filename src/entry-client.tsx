import { StrictMode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, hydrateRoot } from 'react-dom/client';
import Root from './Root';
import { loadRoute, resolve } from './routes';

const container = document.getElementById('root')!;
// Prerendered pages name the route they were rendered for. The 404 page is served at any unknown URL.
const route = await loadRoute(resolve(container.dataset.path ?? window.location.pathname));
const app = (
  <StrictMode>
    <Root route={route} />
  </StrictMode>
);

// Built pages arrive prerendered and only need hydrating; the dev server renders from scratch.
if (container.dataset.path) hydrateRoot(container, app);
else {
  flushSync(() => createRoot(container).render(app));
  // The browser looked for the section the link names before there was one.
  const { hash } = window.location;
  if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ behavior: 'instant' });
}
