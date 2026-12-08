import { XMLParser } from 'fast-xml-parser';
import { categories, compatibilities, type Category, type Compatibility, type Evaluation, type HardwareDoc, type Telemetry } from './model';

type Rule = { hardware: string; firmware: string; batch: string; error: string; compatibility: Compatibility; category: Category; remediation: string; pageId: string };
const parser = new XMLParser({ ignoreAttributes: true, parseTagValue: false, trimValues: true, processEntities: true });
function text(value: unknown): string {
  if (value == null) return '';
  if (typeof value !== 'object') return String(value);
  if (Array.isArray(value)) return value.map(text).join(' ');
  return Object.values(value).map(text).join(' ').replace(/\s+/g, ' ').trim();
}
function collect(node: unknown, tag: string, out: unknown[] = []): unknown[] {
  if (!node || typeof node !== 'object') return out;
  for (const [key, value] of Object.entries(node)) {
    if (key === tag) out.push(...(Array.isArray(value) ? value : [value]));
    else if (typeof value === 'object') collect(value, tag, out);
  }
  return out;
}
export function parseRules(doc: HardwareDoc): Rule[] {
  const rules: Rule[] = [];
  // Confluence storage is XHTML. Restrict executable rules to explicit tables.
  const parsed: unknown = parser.parse(`<root>${doc.body}</root>`);
  for (const table of collect(parsed, 'table')) {
    const rows = collect(table, 'tr') as Record<string, unknown>[];
    if (!rows.length) continue;
    const cells = (row: Record<string, unknown>) => {
      const value = row.th ?? row.td;
      return (Array.isArray(value) ? value : [value]).map(text);
    };
    const headers = cells(rows[0]).map(h => h.toLowerCase().replace(/[^a-z]/g, ''));
    const names = ['hardwarerevision', 'firmwareversion', 'batchid', 'errorcode', 'compatibility', 'rootcause', 'remediation'];
    if (!names.every(h => headers.includes(h))) continue;
    for (const row of rows.slice(1)) {
      const values = cells(row);
      const [hardware, firmware, batch, error, compatibility, category, remediation] = names.map(h => values[headers.indexOf(h)] ?? '');
      if (![hardware, firmware, batch, error, remediation].every(Boolean)) continue;
      if (!compatibilities.includes(compatibility as Compatibility) || !categories.includes(category as Category)) continue;
      rules.push({ hardware, firmware, batch, error, compatibility: compatibility as Compatibility, category: category as Category, remediation, pageId: doc.id });
    }
  }
  return rules;
}
export function evaluate(snapshot: Telemetry, docs: HardwareDoc[]): Evaluation {
  const matches = docs.flatMap(parseRules).filter(rule =>
    rule.hardware === snapshot.hardwareRev &&
    (rule.firmware === '*' || rule.firmware === snapshot.firmwareVersion) &&
    (rule.batch === '*' || rule.batch === snapshot.batchId) &&
    (rule.error === '*' || rule.error === snapshot.errorCode));
  const priority = (r: Rule) => r.compatibility === 'BATCH_RECALL_ADVISORY' ? 100 : r.compatibility === 'INCOMPATIBLE_FIRMWARE' ? 80 : r.category === 'CALIBRATION_DRIFT' ? 60 : 20;
  matches.sort((a, b) => priority(b) - priority(a));
  const rule = matches[0];
  if (!rule) return { category: 'UNKNOWN', compatibility: 'UNKNOWN', confidence: 0,
    reason: 'No explicit matching compatibility rule was found in accessible Confluence pages.',
    evidenceIds: [], steps: ['Ask a hardware engineer to review telemetry and add an approved compatibility rule.'] };
  const evidence = docs.find(d => d.id === rule.pageId)!;
  return { category: rule.category, compatibility: rule.compatibility, confidence: rule.category === 'UNKNOWN' ? 0 : 0.95,
    reason: `${snapshot.hardwareRev} / ${snapshot.firmwareVersion}: ${rule.compatibility}. Matched ${evidence.title}. ${rule.remediation}`,
    evidenceIds: [...new Set(matches.filter(r => priority(r) === priority(rule)).map(r => r.pageId))], steps: [rule.remediation] };
}
