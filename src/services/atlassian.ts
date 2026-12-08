import api, { route } from '@forge/api';

export class AppError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export async function json<T>(response: { ok: boolean; status: number; json(): Promise<unknown> }, operation: string): Promise<T> {
  if (!response.ok) throw new AppError(`${operation} failed (HTTP ${response.status}). Check permissions and app connections.`, response.status >= 500 ? 502 : response.status);
  return await response.json() as T;
}
export async function readIssue(issueKey: string, mode: 'user' | 'app' = 'user') {
  const client = mode === 'user' ? api.asUser() : api.asApp();
  return json<{ key: string; id: string; fields: { project: { key: string; projectTypeKey?: string }; issuetype: { name: string } } }>(
    await client.requestJira(route`/rest/api/3/issue/${issueKey}?fields=project,issuetype`), 'Read issue');
}
export async function requireIssuePermission(issueKey: string, permission: 'EDIT_ISSUES' | 'ADD_COMMENTS') {
  await readIssue(issueKey);
  const result = await json<{ permissions: Record<string, { havePermission: boolean }> }>(
    await api.asUser().requestJira(route`/rest/api/3/mypermissions?issueKey=${issueKey}&permissions=${permission}`), 'Check issue permissions');
  if (!result.permissions[permission]?.havePermission) throw new AppError(`You need ${permission} on this issue.`, 403);
}
