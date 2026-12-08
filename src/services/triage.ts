import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { createHash } from 'node:crypto';
import { AppError, json, readIssue, requireIssuePermission } from './atlassian';
import { diagnosisSchema, type Diagnosis, type DiagnosisInput, type HardwareDoc, type PanelState, type Snapshot } from './model';
import { getDiagnosis, getSnapshot, putDiagnosis } from './store';
import { searchDocs } from './knowledge';
import { evaluate } from './compatibility';

export async function requireSnapshot(issueKey: string) {
  const snapshot = await getSnapshot(issueKey);
  if (!snapshot) throw new AppError('Load sample telemetry or send a gateway snapshot first.', 404);
  return snapshot;
}
export async function getKnowledge(snapshot: Snapshot) {
  const { docs, warning } = await searchDocs(snapshot);
  const evaluation = evaluate(snapshot, docs);
  if (warning) {
    evaluation.confidence = Math.min(evaluation.confidence, 0.5);
    if (evaluation.compatibility === 'COMPATIBLE') {
      evaluation.compatibility = 'UNKNOWN'; evaluation.reason = `${warning} A compatible verdict cannot be established from incomplete results.`;
    }
  }
  // Cache only evaluation, never use a cached result to bypass fresh access checks.
  const evidenceHash = createHash('sha256').update(JSON.stringify(docs.map(d => [d.id, d.version]))).digest('hex').slice(0, 16);
  await kvs.set(`compatibility:${snapshot.issueKey}`, { revision: snapshot.revision, evidenceHash, evaluation, evaluatedAt: new Date().toISOString() });
  return { docs, evaluation, warning };
}
export async function panelState(issueKey: string): Promise<PanelState> {
  const snapshot = await getSnapshot(issueKey);
  if (!snapshot) return { issueKey, docs: [] };
  const state: PanelState = { issueKey, snapshot, docs: [] };
  try {
    const result = await getKnowledge(snapshot);
    state.docs = result.docs; state.evaluation = result.evaluation; state.knowledgeWarning = result.warning;
    const diagnosis = await getDiagnosis(snapshot);
    // Hide diagnoses if their citations are no longer visible in the current search.
    if (diagnosis && diagnosis.evidenceIds.every(id => result.docs.some(d => d.id === id))) state.diagnosis = diagnosis;
  } catch (error) {
    state.knowledgeWarning = error instanceof Error ? error.message : 'Knowledge lookup failed.';
  }
  return state;
}
const paragraph = (value: string) => ({ type: 'paragraph', content: [{ type: 'text', text: value }] });
async function postComment(issueKey: string, diagnosis: Diagnosis, docs: HardwareDoc[]) {
  const lines = [
    `TwinSync ${diagnosis.source === 'rovo' ? 'Rovo' : 'rule-based'} triage — ${diagnosis.category}`,
    `Compatibility: ${diagnosis.compatibility} | Confidence: ${Math.round(diagnosis.confidence * 100)}%`,
    `Snapshot: ${diagnosis.revision}`, diagnosis.summary,
    ...diagnosis.steps.map((s, i) => `${i + 1}. ${s}`),
    ...docs.filter(d => diagnosis.evidenceIds.includes(d.id)).map(d => `Evidence: ${d.title} — ${d.url}`),
  ];
  const issue = await readIssue(issueKey);
  // Request API distinguishes JSM requests from Jira issues. Never fall back to
  // a public Jira comment when a service request lookup fails unexpectedly.
  const request = await api.asUser().requestJira(route`/rest/servicedeskapi/request/${issueKey}`);
  if (request.ok) {
    const comment = await json<{ id: string }>(await api.asUser().requestJira(route`/rest/servicedeskapi/request/${issueKey}/comment`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: lines.join('\n\n'), public: false }),
    }), 'Post internal JSM note');
    return comment.id;
  }
  if (![400, 404].includes(request.status)) throw new AppError('Cannot determine JSM comment visibility; no comment posted.', request.status);
  const projectType = issue.fields.project.projectTypeKey ?? (await json<{ projectTypeKey: string }>(
    await api.asUser().requestJira(route`/rest/api/3/project/${issue.fields.project.key}`), 'Read project type')).projectTypeKey;
  if (!['software', 'business'].includes(projectType)) throw new AppError('Cannot confirm an ordinary Jira project; no public comment posted.', 403);
  const comment = await json<{ id: string }>(await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: { type: 'doc', version: 1, content: lines.map(paragraph) } }),
  }), 'Post Jira triage comment');
  return comment.id;
}
export async function saveDiagnosis(issueKey: string, input: DiagnosisInput, source: Diagnosis['source']) {
  await requireIssuePermission(issueKey, 'ADD_COMMENTS');
  const parsed = diagnosisSchema.parse(input);
  const snapshot = await requireSnapshot(issueKey);
  if (snapshot.revision !== parsed.revision) throw new AppError('Telemetry changed. Refresh and diagnose the latest snapshot.', 409);
  const { docs, evaluation } = await getKnowledge(snapshot);
  if (!parsed.evidenceIds.every(id => docs.some(d => d.id === id))) throw new AppError('Diagnosis includes inaccessible or unrelated evidence.');
  if (parsed.category !== 'UNKNOWN' && !parsed.evidenceIds.length) throw new AppError('A classified diagnosis must cite Confluence evidence.');
  if (parsed.compatibility !== evaluation.compatibility) throw new AppError('Diagnosis must respect the deterministic compatibility verdict.');
  if (evaluation.category !== 'UNKNOWN' && parsed.category !== evaluation.category) throw new AppError('Diagnosis conflicts with the documented root cause.');
  if (!evaluation.evidenceIds.every(id => parsed.evidenceIds.includes(id))) throw new AppError('Include all deterministic rule citations.');
  // Recheck after network calls; revision-specific storage also keeps old results
  // from appearing on a newer snapshot if ingestion races this operation.
  if ((await requireSnapshot(issueKey)).revision !== parsed.revision) throw new AppError('Telemetry changed during diagnosis. Retry.', 409);
  const previous = await getDiagnosis(snapshot);
  if (previous?.commentStatus === 'posted' && JSON.stringify({ ...parsed }) === JSON.stringify({ revision: previous.revision, category: previous.category, confidence: previous.confidence, compatibility: previous.compatibility, summary: previous.summary, steps: previous.steps, evidenceIds: previous.evidenceIds })) return previous;
  const diagnosis: Diagnosis = { ...parsed, savedAt: new Date().toISOString(), source, commentStatus: 'pending' };
  await putDiagnosis(issueKey, diagnosis);
  try {
    diagnosis.commentId = await postComment(issueKey, diagnosis, docs);
    diagnosis.commentStatus = 'posted';
  } catch { diagnosis.commentStatus = 'failed'; }
  await putDiagnosis(issueKey, diagnosis);
  return diagnosis;
}
export async function runTriage(issueKey: string) {
  const snapshot = await requireSnapshot(issueKey);
  const { evaluation } = await getKnowledge(snapshot);
  return saveDiagnosis(issueKey, { revision: snapshot.revision, category: evaluation.category,
    compatibility: evaluation.compatibility, confidence: evaluation.confidence, summary: evaluation.reason,
    steps: evaluation.steps, evidenceIds: evaluation.evidenceIds }, 'deterministic');
}
