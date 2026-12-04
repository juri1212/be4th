import type { ComponentType } from 'react';
import { POSTS, PROJECTS, loadPost, postUrl } from './content';
import { SITE, absoluteUrl } from './site';
import type { Head, Post, Project } from './types';

// Every page of the site. The build prerenders each path; the browser resolves the same table to hydrate.
export const PATHS = ['/', '/blog/', ...POSTS.map(postUrl), '/garage/', '/stelvio/', '/stelvio/template/', '/adventskalender/', '/imprint/', '/privacy/', '/404.html'];

// Each page is its own chunk, so the blog doesn't download the ride and the home page doesn't download posts.
const PAGES = {
  home: () => import('./pages/Home'),
  blog: () => import('./pages/Blog'),
  post: () => import('./pages/Post'),
  garage: () => import('./pages/Garage'),
  stelvio: () => import('./pages/Stelvio'),
  'stelvio-template': () => import('./pages/StelvioTemplate'),
  adventskalender: () => import('./pages/Adventskalender'),
  imprint: () => import('./pages/Imprint'),
  privacy: () => import('./pages/Privacy'),
  'not-found': () => import('./pages/NotFound'),
};

type PageName = keyof typeof PAGES;

const PAGE_FILES: Record<PageName, string> = {
  home: 'Home',
  blog: 'Blog',
  post: 'Post',
  garage: 'Garage',
  stelvio: 'Stelvio',
  'stelvio-template': 'StelvioTemplate',
  adventskalender: 'Adventskalender',
  imprint: 'Imprint',
  privacy: 'Privacy',
  'not-found': 'NotFound',
};

export type Route = { page: Exclude<PageName, 'post'>; path: string } | { page: 'post'; path: string; slug: string };

// A route with its page component and the data that page needs.
export type LoadedRoute =
  | { page: Exclude<PageName, 'post'>; path: string; Page: ComponentType }
  | { page: 'post'; path: string; slug: string; post: Post; Page: ComponentType<{ post: Post }> };

export function resolve(pathname: string): Route {
  const path = pathname.endsWith('/') || pathname.endsWith('.html') ? pathname : `${pathname}/`;
  if (path === '/' || path === '/index.html') return { page: 'home', path: '/' };
  if (path === '/blog/') return { page: 'blog', path };
  if (path === '/garage/') return { page: 'garage', path };
  if (path === '/stelvio/') return { page: 'stelvio', path };
  if (path === '/stelvio/template/') return { page: 'stelvio-template', path };
  if (path === '/adventskalender/') return { page: 'adventskalender', path };
  if (path === '/imprint/') return { page: 'imprint', path };
  if (path === '/privacy/') return { page: 'privacy', path };
  const post = POSTS.find((item) => postUrl(item) === path);
  if (post) return { page: 'post', path, slug: post.slug };
  return { page: 'not-found', path: '/404.html' };
}

export const pageFile = (route: Route) => `src/pages/${PAGE_FILES[route.page]}.tsx`;

export function contentFile(route: Route): string | null {
  if (route.page === 'post') return `content/posts/${route.slug}.md`;
  return null;
}

// Code the page imports only once it runs in the browser, which is worth fetching alongside the page all the same.
export function lazyFile(route: Route): string | null {
  if (route.page === 'garage') return 'src/garage/scene.ts';
  if (route.page === 'stelvio' || route.page === 'stelvio-template') return 'src/stelvio/painting.ts';
  return null;
}

export async function loadRoute(route: Route): Promise<LoadedRoute> {
  if (route.page === 'post') {
    const [page, post] = await Promise.all([PAGES.post(), loadPost(route.slug)]);
    return { ...route, post, Page: page.default };
  }
  const page = await PAGES[route.page]();
  return { ...route, Page: page.default };
}

const person = { '@type': 'Person', '@id': `${SITE.url}/#person`, name: SITE.author, url: SITE.url, sameAs: [SITE.github] };

const breadcrumbs = (...items: { name: string; url: string }[]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [{ name: SITE.name, url: SITE.url }, ...items].map(({ name, url }, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name,
    item: absoluteUrl(url),
  })),
});

// Projects you can download are described as apps, so search engines know what they are and where to get them.
const app = (meta: Project) => ({
  '@type': 'SoftwareApplication',
  '@id': `${absoluteUrl(postUrl(meta))}#app`,
  name: meta.title,
  description: meta.summary,
  applicationCategory: meta.category,
  operatingSystem: meta.os,
  downloadUrl: meta.links.download,
  url: absoluteUrl(postUrl(meta)),
  image: meta.image && absoluteUrl(meta.image),
  author: person,
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
  sameAs: [meta.links.source].filter(Boolean),
});

export function headFor(route: LoadedRoute): Head {
  const base = { url: absoluteUrl(route.path), type: 'website', image: null, jsonLd: null } as const;
  switch (route.page) {
    case 'home':
      return {
        ...base,
        title: `${SITE.author} · ${SITE.role}`,
        description: SITE.description,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            { '@type': 'WebSite', name: SITE.name, url: SITE.url, description: SITE.description, inLanguage: 'en', publisher: person },
            { ...person, jobTitle: SITE.role },
          ],
        },
      };
    case 'blog':
      return { ...base, title: `Writing · ${SITE.name}`, description: `Notes by ${SITE.author} on the things I build and how they work.` };
    case 'garage':
      return {
        ...base,
        title: `Loading up · ${SITE.name}`,
        description: 'A 3D walkthrough of how a gravel bike travels on a 911: front wheel off, fork onto a vacuum-cup rack on the roof.',
      };
    case 'stelvio':
      return {
        ...base,
        title: `Stelvio · ${SITE.name}`,
        description: 'The hairpins of the Stelvio pass, painted stroke by stroke in thick paint with a palette knife, after Werner Bronkhorst.',
      };
    case 'stelvio-template':
      return {
        ...base,
        title: `Paint the Stelvio · ${SITE.name}`,
        description: 'A template for painting the Stelvio by hand: guide lines on a grid, every stroke in order with its colour, size and direction, the paint to mix, and sheets to print at full size.',
      };
    case 'adventskalender':
      return {
        ...base,
        locale: 'de_DE',
        title: `Adventskalender · ${SITE.name}`,
        description: 'Das Bocholter Rathaus als Adventskalender: 24 Türchen mit unnützem Wissen aus Geschichte und Sport.',
      };
    case 'imprint':
      return { ...base, title: `Imprint · ${SITE.name}`, description: `Legal notice and provider identification for ${SITE.name}.` };
    case 'privacy':
      return { ...base, title: `Privacy policy · ${SITE.name}`, description: `How ${SITE.name} handles personal data.` };
    case 'post': {
      const { meta, faq } = route.post;
      // A project's own write-up describes the project; a guide is about the project it names.
      const project = PROJECTS.find((item) => item.slug === (meta.featured ? meta.slug : meta.project));
      const modified = meta.updated ?? meta.date;
      return {
        ...base,
        type: 'article',
        title: `${meta.title} · ${SITE.name}`,
        description: meta.description,
        image: meta.image,
        published: meta.date,
        modified,
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'BlogPosting',
              headline: meta.title,
              description: meta.description,
              datePublished: meta.date,
              dateModified: modified,
              inLanguage: 'en',
              keywords: meta.tags,
              author: person,
              publisher: person,
              image: meta.image && absoluteUrl(meta.image),
              mainEntityOfPage: base.url,
              about: project?.links.download ? app(project) : undefined,
            },
            breadcrumbs({ name: 'Writing', url: '/blog/' }, { name: meta.title, url: route.path }),
            faq.length > 0 && {
              '@type': 'FAQPage',
              url: base.url,
              mainEntity: faq.map(({ question, answer }) => ({
                '@type': 'Question',
                name: question,
                acceptedAnswer: { '@type': 'Answer', text: answer },
              })),
            },
          ].filter(Boolean),
        },
      };
    }
    case 'not-found':
      return { ...base, url: null, title: `Wrong turn · ${SITE.name}`, description: 'This page doesn’t exist.' };
  }
}
