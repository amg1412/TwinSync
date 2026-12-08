import api, { route } from '@forge/api';
import { z } from 'zod';
import { AppError, json } from './atlassian';
import type { HardwareDoc, Snapshot } from './model';
import { demoPages } from './seed-content';

// Escape both CQL string syntax and Lucene's text-query metacharacters.
export function cqlText(value: string) {
  return value.replace(/[+\-&|!(){}\[\]^"~*?:\\/]/g, '\\$&').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}
export function buildCql(snapshot: Pick<Snapshot, 'hardwareRev' | 'batchId' | 'errorCode'>) {
  return `type = page AND (${[snapshot.hardwareRev, snapshot.batchId, snapshot.errorCode]
    .map(value => `text ~ "${cqlText(value)}"`).join(' OR ')}) ORDER BY lastmodified DESC`;
}
type PageResponse = { id: string; title: string; version?: { number: number }; body?: { storage?: { value: string } }; _links?: { webui?: string; base?: string } };
export async function getPage(id: string): Promise<HardwareDoc> {
  const page = await json<PageResponse>(await api.asUser().requestConfluence(route`/wiki/api/v2/pages/${id}?body-format=storage`), 'Read Confluence page');
  if (Buffer.byteLength(page.body?.storage?.value ?? '', 'utf8') > 96000) throw new AppError('Knowledge page exceeds the 96 KB action evidence limit.', 413);
  const webui = page._links?.webui;
  const base = page._links?.base;
  // Relative links stay on the current tenant; never accept document-supplied URLs.
  const url = webui && webui.startsWith('/spaces/') ? `/wiki${webui}` : `/wiki/pages/viewpage.action?pageId=${page.id}`;
  return { id: page.id, title: page.title, url: base && /^https:\/\/[a-zA-Z0-9.-]+\.atlassian\.net\/wiki$/.test(base) ? `${base.replace(/\/wiki$/, '')}${url}` : url,
    version: page.version?.number ?? 1, body: page.body?.storage?.value ?? '' };
}
export async function searchDocs(snapshot: Snapshot) {
  const cql = buildCql(snapshot);
  const result = await json<{ results: { id: string }[]; _links?: { next?: string } }>(
    await api.asUser().requestConfluence(route`/wiki/rest/api/content/search?cql=${cql}&limit=25`), 'Search Confluence');
  const docs: HardwareDoc[] = [];
  let unreadable = false;
  for (const page of result.results) {
    try { docs.push(await getPage(page.id)); }
    catch (error) {
      if (error instanceof AppError && [403, 404, 413].includes(error.status)) unreadable = true;
      else throw error;
    }
  }
  return { docs, warning: result._links?.next ? 'Search limited to 25 pages. Narrow the knowledge base before relying on this evaluation.' : unreadable ? 'Some search results are inaccessible or exceed the 96 KB evidence limit.' : undefined };
}
export async function listSpaces() {
  return json<{ results: { id: string; name: string; key: string }[] }>(
    await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=100`), 'List Confluence spaces');
}
export async function seedKnowledge(spaceId: string) {
  z.string().regex(/^\d+$/).parse(spaceId);
  await json(await api.asUser().requestConfluence(route`/wiki/api/v2/spaces/${spaceId}`), 'Read target space');
  const pages: HardwareDoc[] = [];
  for (const demo of demoPages) {
    const existing = await json<{ results: { id: string }[] }>(
      await api.asUser().requestConfluence(route`/wiki/api/v2/pages?space-id=${spaceId}&title=${demo.title}&limit=5`), 'Find seeded page');
    if (existing.results.length) { pages.push(await getPage(existing.results[0].id)); continue; }
    const created = await json<{ id: string }>(await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spaceId, status: 'current', title: demo.title, body: { representation: 'storage', value: demo.body } }),
    }), 'Create demo knowledge page');
    pages.push(await getPage(created.id));
  }
  return pages;
}
