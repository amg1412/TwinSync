import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  memory: new Map<string, unknown>(), requestJira: vi.fn(), searchDocs: vi.fn(),
}));
vi.mock('@forge/api', () => ({
  default: { asUser: () => ({ requestJira: mocks.requestJira }), asApp: () => ({ requestJira: mocks.requestJira }) },
  route: (strings: TemplateStringsArray, ...args: unknown[]) => strings.reduce((s, part, i) => s + part + (args[i] ?? ''), ''),

}));
vi.mock('@forge/kvs', () => ({
  kvs: { get: async (key: string) => mocks.memory.get(key), set: async (key: string, value: unknown) => { mocks.memory.set(key, structuredClone(value)); } },
}));
vi.mock('../src/services/knowledge', () => ({ searchDocs: mocks.searchDocs }));
import { telemetryWebhook } from '../src/resolvers/telemetry';
import { presets } from '../src/services/presets';
import { getSnapshot, putSnapshot } from '../src/services/store';
import { panelState, runTriage, saveDiagnosis } from '../src/services/triage';
import { demoPages } from '../src/services/seed-content';
const docs = demoPages.map((p, i) => ({ ...p, id: String(i + 1), url: `/wiki/pages/${i + 1}`, version: 1 }));
const ok = (value: unknown, status = 200) => ({ ok: status < 300, status, json: async () => value });
const token = 'a'.repeat(48);
const request = (payload: unknown) => ({ method: 'POST', headers: { authorization: [`Bearer ${token}`] }, body: JSON.stringify(payload) });
beforeEach(() => {
  mocks.memory.clear(); vi.resetAllMocks();
  process.env.TWINSYNC_INGEST_TOKEN = token; process.env.TWINSYNC_ALLOWED_PROJECTS = 'JSM';
  mocks.searchDocs.mockResolvedValue({ docs });
  mocks.requestJira.mockImplementation(async (url: string) => {
    if (url.includes('/mypermissions')) return ok({ permissions: { ADD_COMMENTS: { havePermission: true }, EDIT_ISSUES: { havePermission: true } } });
    if (url.includes('/rest/api/3/project/')) return ok({ projectTypeKey: 'software' });
    if (url.endsWith('/comment')) return ok({ id: '123' }, 201);
    if (url.includes('/servicedeskapi/request/')) return ok({ issueKey: 'JSM-42' });
    if (url.includes('/servicedeskapi/servicedesk/')) return ok({ projectKey: 'JSM' });
    if (url.endsWith('/servicedeskapi/request')) return ok({ issueKey: 'JSM-99' }, 201);
    const key = url.includes('JSM-99') ? 'JSM-99' : 'JSM-42';
    return ok({ key, id: '42', fields: { project: { key: 'JSM' }, issuetype: { name: 'Incident' } } });
  });
});
describe('authenticated ingestion', () => {
  it('stores a snapshot and returns its revision', async () => {
    const result = await telemetryWebhook(request({ issueKey: 'JSM-42', ...presets.A }));
    expect(result.statusCode).toBe(200);
    expect(await getSnapshot('JSM-42')).toMatchObject({ ...presets.A, source: 'gateway' });
    expect(JSON.parse(result.body).revision).toBeTruthy();
  });
  it('requires authentication before reading or writing Jira', async () => {
    const result = await telemetryWebhook({ ...request({ issueKey: 'JSM-42', ...presets.A }), headers: {} });
    expect(result.statusCode).toBe(401); expect(mocks.requestJira).not.toHaveBeenCalled();
    expect(mocks.memory.size).toBe(0);
  });
  it('fails closed when no gateway secret is configured', async () => {
    delete process.env.TWINSYNC_INGEST_TOKEN;
    expect((await telemetryWebhook(request({ issueKey: 'JSM-42', ...presets.A }))).statusCode).toBe(503);
  });
  it('enforces project allowlists', async () => {
    expect((await telemetryWebhook(request({ issueKey: 'OTHER-1', ...presets.A }))).statusCode).toBe(403);
    expect(mocks.requestJira).not.toHaveBeenCalled();
  });
  it('rejects invalid JSON, oversized bodies and unsupported methods', async () => {
    expect((await telemetryWebhook({ ...request({}), body: '{' })).statusCode).toBe(400);
    expect((await telemetryWebhook({ ...request({}), body: 'x'.repeat(64001) })).statusCode).toBe(413);
    expect((await telemetryWebhook({ ...request({}), method: 'GET' })).statusCode).toBe(405);
  });
  it('creates a JSM request and associates its telemetry', async () => {
    const result = await telemetryWebhook(request({ ...presets.A, incident: { serviceDeskId: '1', requestTypeId: '2', summary: 'Field incident' } }));
    expect(result.statusCode).toBe(201);
    expect(await getSnapshot('JSM-99')).toMatchObject({ deviceId: presets.A.deviceId });
  });
  it('does not create an incident in an unauthorized service desk', async () => {
    mocks.requestJira.mockResolvedValue(ok({ projectKey: 'OTHER' }));
    expect((await telemetryWebhook(request({ ...presets.A, incident: { serviceDeskId: '1', requestTypeId: '2', summary: 'Field incident' } }))).statusCode).toBe(403);
    expect(mocks.requestJira).toHaveBeenCalledTimes(1);
  });
});
describe('triage persistence and comments', () => {
  it('saves evidence-backed triage and posts an internal JSM comment', async () => {
    await putSnapshot('JSM-42', presets.A, 'simulator');
    const result = await runTriage('JSM-42');
    expect(result).toMatchObject({ category: 'KNOWN_BATCH_DEFECT', compatibility: 'BATCH_RECALL_ADVISORY', commentStatus: 'posted' });
    const comment = mocks.requestJira.mock.calls.find(([url]) => String(url).endsWith('/comment'));
    expect(JSON.parse(comment![1].body).public).toBe(false);
    expect((await panelState('JSM-42')).diagnosis?.revision).toBe(result.revision);
  });
  it('does not duplicate a posted diagnosis on an ordinary retry', async () => {
    await putSnapshot('JSM-42', presets.A, 'simulator');
    await runTriage('JSM-42'); await runTriage('JSM-42');
    expect(mocks.requestJira.mock.calls.filter(([url]) => String(url).endsWith('/comment'))).toHaveLength(1);
  });
  it('hides a previous diagnosis after new telemetry arrives', async () => {
    await putSnapshot('JSM-42', presets.A, 'simulator'); await runTriage('JSM-42');
    await putSnapshot('JSM-42', presets.B, 'simulator');
    expect((await panelState('JSM-42')).diagnosis).toBeUndefined();
  });
  it('rejects stale Rovo writes', async () => {
    await putSnapshot('JSM-42', presets.A, 'simulator'); const result = await runTriage('JSM-42');
    await putSnapshot('JSM-42', presets.B, 'simulator');
    await expect(saveDiagnosis('JSM-42', { revision: result.revision, category: result.category, confidence: result.confidence,
      compatibility: result.compatibility, summary: result.summary, steps: result.steps, evidenceIds: result.evidenceIds }, 'rovo')).rejects.toThrow('Telemetry changed');
  });
  it('rejects a Rovo verdict that contradicts a recall', async () => {
    const snapshot = await putSnapshot('JSM-42', presets.A, 'simulator');
    await expect(saveDiagnosis('JSM-42', { revision: snapshot.revision, category: 'UNKNOWN', confidence: 0.99,
      compatibility: 'COMPATIBLE', summary: 'Looks fine', steps: ['Resume'], evidenceIds: ['2'] }, 'rovo')).rejects.toThrow('deterministic compatibility');
  });
  it('preserves a saved diagnosis when posting fails and reports failure', async () => {
    await putSnapshot('JSM-42', presets.A, 'simulator');
    const original = mocks.requestJira.getMockImplementation()!;
    mocks.requestJira.mockImplementation(async (url: string, options?: unknown) => url.endsWith('/comment') ? ok({}, 403) : original(url, options));
    expect((await runTriage('JSM-42')).commentStatus).toBe('failed');
    expect((await panelState('JSM-42')).diagnosis?.commentStatus).toBe('failed');
  });
  it('withholds a saved diagnosis if its evidence is no longer accessible', async () => {
    await putSnapshot('JSM-42', presets.A, 'simulator'); await runTriage('JSM-42');
    mocks.searchDocs.mockResolvedValue({ docs: [] });
    expect((await panelState('JSM-42')).diagnosis).toBeUndefined();
  });
  it('does not label incomplete knowledge as compatible', async () => {
    await putSnapshot('JSM-42', presets.C, 'simulator');
    mocks.searchDocs.mockResolvedValue({ docs, warning: 'Search truncated' });
    expect((await panelState('JSM-42')).evaluation?.compatibility).toBe('UNKNOWN');
  });
  it('never falls back to a public Jira comment for a hidden JSM request', async () => {
    await putSnapshot('JSM-42', presets.A, 'simulator');
    const original = mocks.requestJira.getMockImplementation()!;
    mocks.requestJira.mockImplementation(async (url: string, options?: unknown) => {
      if (url.includes('/servicedeskapi/request/')) return ok({}, 404);
      if (url.includes('/rest/api/3/issue/')) return ok({ key: 'JSM-42', id: '42', fields: {
        project: { key: 'JSM', projectTypeKey: 'service_desk' }, issuetype: { name: 'Incident' },
      } });
      return original(url, options);
    });
    expect((await runTriage('JSM-42')).commentStatus).toBe('failed');
    expect(mocks.requestJira.mock.calls.some(([url]) => String(url).endsWith('/comment'))).toBe(false);
  });
  it('posts an ADF comment to ordinary Jira issues', async () => {
    await putSnapshot('JSM-42', presets.B, 'simulator');
    const original = mocks.requestJira.getMockImplementation()!;
    mocks.requestJira.mockImplementation(async (url: string, options?: unknown) => {
      if (url.includes('/servicedeskapi/request/')) return ok({}, 404);
      return original(url, options);
    });
    expect((await runTriage('JSM-42')).commentStatus).toBe('posted');
    const comment = mocks.requestJira.mock.calls.find(([url]) => String(url).endsWith('/comment'));
    expect(comment![0]).toContain('/rest/api/3/issue/');
    expect(JSON.parse(comment![1].body).body).toMatchObject({ type: 'doc', version: 1 });
  });
});
