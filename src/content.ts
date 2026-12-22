import type { Post, PostMeta, Project, WriteUp } from './types';

// Metadata for every post is bundled eagerly (it's small and every page lists some of it).
// Full bodies are loaded per page, so each page only downloads its own content.

const byDate = (a: PostMeta, b: PostMeta) => b.date.localeCompare(a.date);

export const POSTS = Object.values(
  import.meta.glob<PostMeta>('../content/posts/*.md', { query: '?meta', import: 'default', eager: true }),
).sort(byDate);

// A post with the extra front matter for a chapter on the start page is the write-up of a project.
const isWriteUp = (post: PostMeta): post is WriteUp => post.featured !== undefined;

export const WRITE_UPS = POSTS.filter(isWriteUp);

// Projects without a write-up have the same front matter and no page of their own.
const UNWRITTEN = Object.values(
  import.meta.glob<Project>('../content/projects/*.md', { query: '?meta', import: 'default', eager: true }),
);

// Things I've built. `featured` sets their order on the start page, where each gets its own stage.
export const PROJECTS: Project[] = [...WRITE_UPS, ...UNWRITTEN].sort((a, b) => a.featured - b.featured);

const postBodies = import.meta.glob<Post>('../content/posts/*.md', { import: 'default' });

export async function loadPost(slug: string): Promise<Post> {
  const load = postBodies[`../content/posts/${slug}.md`];
  if (!load) throw new Error(`No post named ${slug}`);
  return load();
}

export const postUrl = (post: Pick<PostMeta, 'slug'>) => `/blog/${post.slug}/`;

export const hasWriteUp = (project: Project) => WRITE_UPS.some((post) => post.slug === project.slug);

// Where a project's title leads: its website, else its write-up, or the project itself while there is neither.
export const projectUrl = (project: Project) =>
  project.links.website ?? (hasWriteUp(project) ? postUrl(project) : (project.links.live ?? project.links.source));
