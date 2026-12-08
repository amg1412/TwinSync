import Resolver from '@forge/resolver';
import { z } from 'zod';
import { resolveIssueTarget } from '../services/issue-target';
import { AppError, requireIssuePermission } from '../services/atlassian';
import { listSpaces, seedKnowledge } from '../services/knowledge';
import { presets } from '../services/presets';
import { putSnapshot } from '../services/store';
import { panelState, runTriage } from '../services/triage';

const resolver = new Resolver();
type PanelContext = { extension?: { issue?: { key?: string } } };
// Error envelopes retain actionable API/permission errors through the Forge bridge.
function define(name: string, fn: (request: { context: PanelContext; payload: Record<string, unknown> }) => Promise<unknown>) {
  resolver.define(name, async request => {
    try { return { ok: true, data: await fn(request) }; }
    catch (error) { return { ok: false, error: error instanceof AppError ? error.message : error instanceof z.ZodError ? 'Invalid input.' : error instanceof Error ? error.message : 'Operation failed.' }; }
  });
}
define('getPanel', async ({ context, payload }) => panelState(await resolveIssueTarget(context, payload)));
define('simulate', async ({ context, payload }) => {
  const key = await resolveIssueTarget(context, payload);
  await requireIssuePermission(key, 'EDIT_ISSUES');
  const preset = z.enum(['A', 'B', 'C']).parse(payload.preset);
  await putSnapshot(key, presets[preset], 'simulator');
  return panelState(key);
});
define('runTriage', async ({ context, payload }) => runTriage(await resolveIssueTarget(context, payload)));
define('listSpaces', async ({ context, payload }) => { await resolveIssueTarget(context, payload); return listSpaces(); });
define('seedKnowledge', async ({ context, payload }) => {
  await resolveIssueTarget(context, payload);
  return seedKnowledge(z.string().regex(/^\d+$/).parse(payload.spaceId));
});
export const handler = resolver.getDefinitions();
