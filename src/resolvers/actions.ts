import { issueKeySchema, diagnosisSchema } from '../services/model';
import { readIssue } from '../services/atlassian';
import { requireSnapshot, getKnowledge, saveDiagnosis } from '../services/triage';

async function target(payload: { issueKey?: unknown }) {
  const key = issueKeySchema.parse(payload.issueKey);
  return (await readIssue(key)).key;
}
export async function getIssueTelemetry(payload: { issueKey?: unknown }) {
  const snapshot = await requireSnapshot(await target(payload));
  return { issueKey: snapshot.issueKey, revision: snapshot.revision, receivedAt: snapshot.receivedAt,
    device_id: snapshot.deviceId, hardware_rev: snapshot.hardwareRev, batch_id: snapshot.batchId,
    firmware_version: snapshot.firmwareVersion, error_code: snapshot.errorCode,
    operating_temp_c: snapshot.operatingTempC, sensor_readings: snapshot.sensorReadings, stack_trace_snippet: snapshot.logs };
}
export async function searchHardwareDocs(payload: { issueKey?: unknown }) {
  const snapshot = await requireSnapshot(await target(payload));
  const result = await getKnowledge(snapshot);
  return { revision: snapshot.revision, ...result };
}
export async function saveTriageDiagnosis(payload: { issueKey?: unknown; diagnosisJson?: unknown }) {
  const issueKey = await target(payload);
  if (typeof payload.diagnosisJson !== 'string' || payload.diagnosisJson.length > 24000) throw new Error('diagnosisJson must be a JSON string of at most 24 KB.');
  return saveDiagnosis(issueKey, diagnosisSchema.parse(JSON.parse(payload.diagnosisJson)), 'rovo');
}
