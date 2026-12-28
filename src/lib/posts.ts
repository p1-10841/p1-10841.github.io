import { getCollection, type CollectionEntry } from 'astro:content';
import { sections as configured } from '../data/notion.json';
import { hostOf, kindOf, primarySource, releaseMark } from './sources.mjs';
import type { Family } from './tree';

export interface Provider { name: string; image: string }
export interface Section {
  slug: string; title: string; topic: string; topicName: string; image: string;
  byline: string; lang: string; showEmpty?: boolean; provider?: Provider; families?: Family[];
}
export interface Topic {
  slug: string; title: string; topic: string; topicName: string; image: string;
  lang: string; showEmpty?: boolean; slugs: string[]; providers: Provider[]; families?: Family[];
}
// Le guide importate non sono newsletter: non alterano i temi, la ricerca
// delle notizie, le famiglie o il menu delle newsletter.
export const sections: Section[] = configured.filter((section) => !('kind' in section && section.kind === 'guide'));
const playbooks = configured.find((section) => 'guideLabels' in section);
export const playbookLabels: Record<string, string> = playbooks?.guideLabels ?? {};
export const playbookByline = playbooks?.byline;
export const topics: Topic[] = [...new Set(sections.map(({ topic }) => topic))].map((topic) => {
  const members = sections.filter((section) => section.topic === topic);
  const first = members[0];
  return { ...first, slug: members.length > 1 ? topic : first.slug,
    slugs: members.map(({ slug }) => slug),
    providers: members.flatMap(({ provider }) => provider ? [provider] : []) };
});

/** Le voci pubblicate, dalla più recente. Le bozze si vedono solo in sviluppo. */
export async function published() {
  const drafts = import.meta.env.DEV;
  const posts = await getCollection('posts', ({ data }) => drafts || !data.draft);
  return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime() || a.id.localeCompare(b.id));
}

export type Post = CollectionEntry<'posts'>;

/** Le voci di una sezione che arriva da Notion: stanno in una cartella con il suo nome. */
export const inSection = (posts: Post[], slug: string) => posts.filter((post) => post.id.startsWith(`${slug}/`));
export const sectionOf = (post: Post) => sections.find((section) => post.id.startsWith(`${section.slug}/`));
export const inTopic = (posts: Post[], topic: Topic) => posts.filter((post) => topic.slugs.some((slug) => post.id.startsWith(`${slug}/`)));

export const newsSource = (post: Post) => primarySource(post.body ?? '', post.data.sourceUrl);

/** Le fonti di una notizia: la principale e, se c'è, la seconda. */
export const newsSources = (post: Post) => [newsSource(post), post.data.secondSourceUrl].filter((address): address is string => Boolean(address));

export const dayOf = (post: Post) => post.data.date.toISOString().slice(0, 10);

/** Le voci raggruppate per giorno, dal più recente. */
export function byDay(posts: Post[]) {
  const days = new Map<string, Post[]>();
  for (const post of posts) days.set(dayOf(post), [...(days.get(dayOf(post)) ?? []), post]);
  return [...days].map(([day, posts]) => ({ day, posts }));
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#10': ' ' };
/** Il testo di una voce senza tag, per la ricerca. */
export const plainText = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&(amp|lt|gt|quot|#39|#10);/g, (_, name) => entities[name]).replace(/\s+/g, ' ').trim();

/** Le famiglie di un tema: quelle ricavate dai temi di Notion, altrimenti una per ogni sezione. */
export const familiesOf = (topic: Topic): Family[] => topic.families
  ?? sections.filter(({ slug }) => topic.slugs.includes(slug)).map(({ slug, title, provider }) => ({ key: slug, label: provider?.name ?? title }));

/** Le fonti (i domini) e le categorie di una notizia, per il filtro della ricerca. */
export function facetsOf(post: Post, families: { key: string }[]) {
  const family = kindOf(sectionOf(post), post.data.family, families);
  return {
    hosts: [...new Set(newsSources(post).map(hostOf).filter(Boolean))],
    kinds: [family, releaseMark(post.data, newsSource(post)) ? 'release' : undefined].filter((kind): kind is string => Boolean(kind)),
  };
}
