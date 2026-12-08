import api, { route } from '@forge/api';
import { createHash, timingSafeEqual } from 'node:crypto';
import { ZodError } from 'zod';
import { AppError, json, readIssue } from '../services/atlassian';
import { ingestSchema, telemetrySchema } from '../services/model';
import { putSnapshot } from '../services/store';

export type WebRequest = { method: string; headers: Record<string, string[] | undefined>; body?: string };
const response = (statusCode: number, body: unknown) => ({ statusCode, headers: { 'Content-Type': ['application/json'], 'Cache-Control': ['no-store'] }, body: JSON.stringify(body) });
export function authenticate(headers: WebRequest['headers']) {
  const secret = process.env.TWINSYNC_INGEST_TOKEN;
  if (!secret || secret.length < 32) throw new AppError('Gateway ingestion is not configured.', 503);
  const value = Object.entries(headers).find(([name]) => name.toLowerCase() === 'authorization')?.[1]?.[0] ?? '';
  const expected = createHash('sha256').update(`Bearer ${secret}`).digest();
  const actual = createHash('sha256').update(value).digest();
  if (!timingSafeEqual(expected, actual)) throw new AppError('Unauthorized.', 401);
}
function allowedProject(key: string) {
  const projects = (process.env.TWINSYNC_ALLOWED_PROJECTS ?? '').split(',').map(p => p.trim()).filter(Boolean);
  if (!projects.length) throw new AppError('No gateway projects configured.', 503);
  if (!projects.includes(key)) throw new AppError('Gateway is not authorized for this project.', 403);
}
export async function telemetryWebhook(request: WebRequest) {
  let createdIssueKey: string | undefined;
  try {
    if (request.method.toUpperCase() !== 'POST') return { ...response(405, { error: 'Use POST.' }), headers: { ...response(405, {}).headers, Allow: ['POST'] } };
    authenticate(request.headers);
    if (Buffer.byteLength(request.body ?? '', 'utf8') > 64000) throw new AppError('Payload exceeds 64 KB.', 413);
    let raw: unknown;
    try { raw = JSON.parse(request.body ?? ''); } catch { throw new AppError('Invalid JSON.'); }
    const payload = ingestSchema.parse(raw);
    let issueKey = payload.issueKey;
    if (payload.incident) {
      const desk = await json<{ projectKey: string }>(await api.asApp().requestJira(route`/rest/servicedeskapi/servicedesk/${payload.incident.serviceDeskId}`), 'Read service desk');
      allowedProject(desk.projectKey);
      const incident = await json<{ issueKey: string }>(await api.asApp().requestJira(route`/rest/servicedeskapi/request`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serviceDeskId: payload.incident.serviceDeskId, requestTypeId: payload.incident.requestTypeId,
          requestFieldValues: { summary: payload.incident.summary, description: `TwinSync field fault: ${payload.deviceId} / ${payload.errorCode}` } }),
      }), 'Create JSM incident');
      issueKey = incident.issueKey; createdIssueKey = issueKey;
    }
    if (!issueKey) throw new AppError('Issue key is required.');
    allowedProject(issueKey.split('-')[0]);
    const issue = await readIssue(issueKey, 'app');
    allowedProject(issue.fields.project.key);
    const { issueKey: _key, incident: _incident, ...telemetry } = payload;
    const snapshot = await putSnapshot(issue.key, telemetrySchema.parse(telemetry), 'gateway');
    return response(createdIssueKey ? 201 : 200, { issueKey: issue.key, revision: snapshot.revision, receivedAt: snapshot.receivedAt });
  } catch (error) {
    const status = error instanceof AppError ? error.status : error instanceof ZodError ? 400 : 500;
    return response(status, { error: error instanceof ZodError ? 'Invalid telemetry payload.' : error instanceof AppError ? error.message : 'Telemetry could not be stored.',
      ...(createdIssueKey ? { createdIssueKey, retryWithIssueKey: true } : {}) });
  }
}
