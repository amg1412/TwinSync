import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@forge/api', () => ({
  default: { asUser: () => ({ requestConfluence: mocks.request }) },
  route: (strings: TemplateStringsArray, ...args: unknown[]) => strings.reduce((s, part, i) => s + part + (args[i] ?? ''), ''),
}));
import { buildCql, getPage, searchDocs, seedKnowledge } from '../src/services/knowledge';
import { presets } from '../src/services/presets';
const ok = (value: unknown, status = 200) => ({ ok: status < 300, status, json: async () => value });
const page = { id: '1', title: 'Hardware matrix', version: { number: 2 }, body: { storage: { value: '<p>REV-D1</p>' } }, _links: { webui: '/spaces/HW/pages/1', base: 'https://example.atlassian.net/wiki' } };
beforeEach(() => vi.resetAllMocks());
describe('Confluence integration', () => {
  it('restricts CQL to pages and searches all three hardware identifiers', () => {
    const cql = buildCql(presets.A);
    expect(cql).toContain('type = page AND (');
    expect(cql).toContain(' OR ');
    expect((cql.match(/text ~/g) ?? [])).toHaveLength(3);
    expect(cql).toContain('ERR_IMU_GYRO_DRIFT_0x4F');
  });
  it('hydrates matched pages from REST v2 and surfaces their versions and links', async () => {
    mocks.request.mockResolvedValueOnce(ok({ results: [{ id: '1' }] })).mockResolvedValueOnce(ok(page));
    const result = await searchDocs({ ...presets.A, issueKey: 'JSM-42', revision: 'x', receivedAt: 'now', source: 'gateway' });
    expect(result.docs[0]).toMatchObject({ id: '1', version: 2, url: 'https://example.atlassian.net/wiki/spaces/HW/pages/1' });
  });
  it('warns when results are truncated', async () => {
    mocks.request.mockResolvedValue(ok({ results: [], _links: { next: '/next' } }));
    const result = await searchDocs({ ...presets.A, issueKey: 'JSM-42', revision: 'x', receivedAt: 'now', source: 'gateway' });
    expect(result.warning).toContain('25');
  });
  it('does not construct links from an untrusted webui URL', async () => {
    mocks.request.mockResolvedValue(ok({ ...page, _links: { webui: 'javascript:alert(1)', base: 'https://evil.example' } }));
    expect((await getPage('1')).url).toBe('/wiki/pages/viewpage.action?pageId=1');
  });
  it('creates exactly three pages in the selected space', async () => {
    mocks.request.mockImplementation(async (url: string, options?: { method?: string; body?: string }) => {
      if (url.includes('/spaces/')) return ok({ id: '77' });
      if (options?.method === 'POST') { expect(JSON.parse(options.body!).spaceId).toBe('77'); return ok({ id: '1' }, 201); }
      if (url.includes('space-id=')) return ok({ results: [] });
      return ok(page);
    });
    expect(await seedKnowledge('77')).toHaveLength(3);
    expect(mocks.request.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(3);
  });
  it('reuses existing pages when seeding again', async () => {
    mocks.request.mockImplementation(async (url: string) => url.includes('/spaces/') ? ok({ id: '77' })
      : url.includes('space-id=') ? ok({ results: [{ id: '1' }] }) : ok(page));
    expect(await seedKnowledge('77')).toHaveLength(3);
    expect(mocks.request.mock.calls.every(([, options]) => !options?.method)).toBe(true);
  });
});
