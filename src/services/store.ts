import { kvs } from '@forge/kvs';
import { randomUUID } from 'node:crypto';
import type { Diagnosis, Snapshot, Telemetry } from './model';

export async function getSnapshot(issueKey: string): Promise<Snapshot | undefined> {
  return kvs.get<Snapshot>(`telemetry:${issueKey}`);
}
export async function putSnapshot(issueKey: string, payload: Telemetry, source: Snapshot['source']) {
  const snapshot: Snapshot = { ...payload, issueKey, revision: randomUUID(), receivedAt: new Date().toISOString(), source };
  await kvs.set(`telemetry:${issueKey}`, snapshot);
  await kvs.set(`batch:${issueKey}`, { batchId: payload.batchId, hardwareRev: payload.hardwareRev, revision: snapshot.revision });
  return snapshot;
}
export async function getDiagnosis(snapshot: Snapshot): Promise<Diagnosis | undefined> {
  return kvs.get<Diagnosis>(`diagnosis:${snapshot.issueKey}:${snapshot.revision}`);
}
export async function putDiagnosis(issueKey: string, diagnosis: Diagnosis) {
  await kvs.set(`diagnosis:${issueKey}:${diagnosis.revision}`, diagnosis);
}
