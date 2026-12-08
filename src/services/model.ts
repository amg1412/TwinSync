import { z } from 'zod';

export const issueKeySchema = z.string().regex(/^[A-Z][A-Z0-9_]*-[1-9][0-9]*$/);
const identifier = z.string().trim().min(1).max(120).regex(/^[a-zA-Z0-9_.:/-]+$/);
export const telemetrySchema = z.object({
  deviceId: identifier, hardwareRev: identifier, batchId: identifier,
  firmwareVersion: identifier, errorCode: identifier,
  operatingTempC: z.number().finite().min(-273.15).max(2000),
  sensorReadings: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/), z.number().finite())
    .refine(v => Object.keys(v).length <= 64, 'At most 64 sensor readings'),
  logs: z.string().max(16000),
}).strict();
export const ingestSchema = telemetrySchema.extend({
  issueKey: issueKeySchema.optional(),
  incident: z.object({
    serviceDeskId: z.string().regex(/^\d+$/), requestTypeId: z.string().regex(/^\d+$/),
    summary: z.string().min(1).max(200),
  }).strict().optional(),
}).refine(v => Boolean(v.issueKey) !== Boolean(v.incident), 'Provide exactly one of issueKey or incident');
export type Telemetry = z.infer<typeof telemetrySchema>;
export type Snapshot = Telemetry & { issueKey: string; revision: string; receivedAt: string; source: 'gateway' | 'simulator' };
export const categories = ['KNOWN_BATCH_DEFECT', 'FIRMWARE_REGRESSION', 'CALIBRATION_DRIFT', 'UNKNOWN'] as const;
export const compatibilities = ['COMPATIBLE', 'INCOMPATIBLE_FIRMWARE', 'BATCH_RECALL_ADVISORY', 'UNKNOWN'] as const;
export type Category = typeof categories[number];
export type Compatibility = typeof compatibilities[number];
export type HardwareDoc = { id: string; title: string; url: string; version: number; body: string };
export type Evaluation = {
  category: Category; compatibility: Compatibility; reason: string;
  evidenceIds: string[]; steps: string[]; confidence: number;
};
export const diagnosisSchema = z.object({
  revision: z.string().uuid(), category: z.enum(categories), confidence: z.number().min(0).max(1),
  compatibility: z.enum(compatibilities), summary: z.string().min(1).max(3000),
  steps: z.array(z.string().min(1).max(1000)).min(1).max(12),
  evidenceIds: z.array(z.string().regex(/^\d+$/)).max(25),
}).strict();
export type DiagnosisInput = z.infer<typeof diagnosisSchema>;
export type Diagnosis = DiagnosisInput & {
  savedAt: string; source: 'deterministic' | 'rovo'; commentStatus: 'pending' | 'posted' | 'failed';
  commentId?: string;
};
export type PanelState = {
  issueKey: string; snapshot?: Snapshot; docs: HardwareDoc[]; evaluation?: Evaluation;
  diagnosis?: Diagnosis; knowledgeWarning?: string;
};
