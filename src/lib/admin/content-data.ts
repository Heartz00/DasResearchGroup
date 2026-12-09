import 'server-only';
import { contentFreshness, wp, wpCached } from './wordpress';
import { memoKey, remember } from './memo';
import type { Session } from './session';
import { contentModel } from './content-model';
import { type WPRecord, rawTitle } from './records';
import { normalizeSite } from '../content/normalize';
import { fieldBoolean } from '../wordpress/fields';
import { sections, text } from '../wordpress/adapters';
import { contentKey, publicationKey } from '../wordpress/content-keys';
import { extractDoi, type PublicationPeer } from './publication-checks';
import type { Taxonomy, Media } from '../content/types';
export async function allRecords(
  kind: string,
  session: Session,
  capabilities: Record<string, boolean>,
  { fresh = false } = {},
) {
  const context =
    (kind === 'categories' || kind === 'tags') &&
    !capabilities.manage_categories
      ? 'view'
      : 'edit';
  const statuses = [
    'publish',
    'draft',
    'pending',
    'future',
    ...(capabilities[
      kind === 'pages' ? 'read_private_pages' : 'read_private_posts'
    ]
      ? ['private']
      : []),
  ];
  const ownOnly =
    (kind === 'posts' || kind === 'media') && !capabilities.edit_others_posts;
  const path = (page: number) =>
    `${kind}?context=${context}&per_page=100&page=${page}${kind === 'pages' || kind === 'posts' ? `&status=${statuses.join(',')}` : ''}${kind === 'media' ? '&media_type=image' : ''}${ownOnly ? `&author=${session.userId}` : ''}`;
  const read = (page: number) =>
    fresh
      ? wp<WPRecord[]>(path(page), session)
      : wpCached<WPRecord[]>(path(page), session);
  // The first page reports the page count; the rest load side by side.
  const first = await read(1);
  if (first.pages > 100)
    throw new Error('This collection needs a narrower search.');
  const rest = await Promise.all(
    Array.from({ length: first.pages - 1 }, (_, i) => read(i + 2)),
  );
  return [first, ...rest].flatMap((response) => response.data);
}
export async function managedData(
  area: string,
  session: Session,
  capabilities: Record<string, boolean>,
  { fresh = false }: { fresh?: boolean } = {},
) {
  if (fresh) return loadManagedData(area, session, capabilities, true);
  return remember(
    `data:${memoKey(session.username, session.password, 'managed', area, JSON.stringify(capabilities))}`,
    contentFreshness,
    () => loadManagedData(area, session, capabilities, false),
  );
}
async function loadManagedData(
  area: string,
  session: Session,
  capabilities: Record<string, boolean>,
  fresh: boolean,
) {
  const model = contentModel(area);
  const options = { fresh };
  const [pages, posts, media, categories, tags] = await Promise.all([
    capabilities.edit_pages
      ? allRecords('pages', session, capabilities, options)
      : Promise.resolve([]),
    model.kind === 'posts'
      ? allRecords('posts', session, capabilities, options)
      : Promise.resolve([]),
    capabilities.upload_files
      ? allRecords('media', session, capabilities, options)
      : Promise.resolve([]),
    model.kind === 'posts'
      ? allRecords('categories', session, capabilities, options)
      : Promise.resolve([]),
    model.kind === 'posts'
      ? allRecords('tags', session, capabilities, options)
      : Promise.resolve([]),
  ]);
  const taxonomy = (records: WPRecord[]): Taxonomy[] =>
    records.map((r) => ({
      id: r.id,
      slug: r.slug || '',
      name: r.name || rawTitle(r),
    }));
  const page = (p: WPRecord) => ({
    id: p.id,
    slug: p.slug || '',
    title: rawTitle(p),
    html: p.content?.rendered ?? p.content?.raw ?? '',
    link: '',
    modified: p.modified_gmt || '',
    featuredMedia: p.featured_media || 0,
    parent: p.parent,
  });
  const publicMedia: Media[] = media.map((m) => ({
    id: m.id,
    url: m.source_url || '',
    alt: m.alt_text || '',
    caption: m.caption?.raw || '',
    ...m.media_details,
  }));
  const site = normalizeSite({
    pages: pages.filter((p) => p.status === 'publish').map(page),
    posts: posts
      .filter((p) => p.status === 'publish')
      .map((p) => ({
        ...page(p),
        date: p.date_gmt ? `${p.date_gmt}Z` : '',
        categories: p.categories || [],
        tags: p.tags || [],
      })),
    media: publicMedia,
    categories: taxonomy(categories),
    tags: taxonomy(tags),
    mode: 'live',
  });
  const parent = pages.find((p) => p.slug === model.parent);
  const category = categories.find((c) => c.slug === model.category);
  const records = model.single
    ? pages.filter((p) => p.slug === model.slug)
    : model.parent
      ? pages.filter(
          (p) =>
            parent &&
            p.parent === parent.id &&
            (area === 'funding'
              ? fieldBoolean(sections(p.content?.raw || '')['managed funder'])
              : area === 'research'
                ? !fieldBoolean(
                    sections(p.content?.raw || '')['managed funder'],
                  )
                : true),
        )
      : posts.filter((p) => category && p.categories?.includes(category.id));
  return {
    model,
    pages,
    posts,
    media,
    categories,
    tags,
    site,
    parent,
    category,
    records,
  };
}

/**
 * Loads the shared content lists in the background once someone is signed
 * in, so the first click into any section does not wait for WordPress.
 */
export async function warmAdminData(
  session: Session,
  capabilities: Record<string, boolean>,
) {
  const kinds = [
    ...(capabilities.edit_pages ? ['pages'] : []),
    ...(capabilities.upload_files ? ['media'] : []),
    'posts',
    'categories',
    'tags',
  ];
  await Promise.allSettled(
    kinds.map((kind) => allRecords(kind, session, capabilities)),
  );
}

/**
 * Every publication the admin lists, for the duplicate check: saved entries
 * (drafts included, removed ones left out) and original bibliography entries
 * that have not been taken over by a saved entry.
 */
export function publicationPeers(
  data: Awaited<ReturnType<typeof loadManagedData>>,
): PublicationPeer[] {
  const saved = data.records.filter(
    (r) =>
      !fieldBoolean(sections(r.content?.raw || '')['removed from website']),
  );
  const takenOver = new Set(
    data.records.map((r) =>
      contentKey(sections(r.content?.raw || '')['legacy source'] ?? ''),
    ),
  );
  return [
    ...saved.map((record) => {
      const s = sections(record.content?.raw || '');
      return {
        id: String(record.id),
        title: rawTitle(record),
        year: text(s.year ?? ''),
        doi:
          extractDoi(text(s.doi ?? '')) ||
          extractDoi(text(s.link ?? '')) ||
          extractDoi(text(s['original citation'] ?? '')),
        status: text(s.status ?? ''),
      };
    }),
    ...data.site.publications
      .filter(
        (p) => p.id.startsWith('legacy-') && !takenOver.has(publicationKey(p)),
      )
      .map((p) => ({
        id: p.id,
        title: p.title,
        year: p.year ? String(p.year) : '',
        doi:
          extractDoi(p.doi || '') ||
          extractDoi(p.link || '') ||
          extractDoi(text(p.html)),
        status: p.status,
      })),
  ];
}
