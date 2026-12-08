import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ readIssue: vi.fn() }));
vi.mock('../src/services/atlassian', () => ({ readIssue: mocks.readIssue }));
import { resolveIssueTarget } from '../src/services/issue-target';
beforeEach(() => { vi.resetAllMocks(); mocks.readIssue.mockImplementation(async (key: string) => ({ key })); });
it('uses the selected issue from the standalone page after checking user access', async () => {
  expect(await resolveIssueTarget({}, { issueKey: 'TWIN-1' })).toBe('TWIN-1');
  expect(mocks.readIssue).toHaveBeenCalledWith('TWIN-1');
});
it('keeps the issue panel attached to its context issue', async () => {
  expect(await resolveIssueTarget({ extension: { issue: { key: 'TWIN-2' } } }, { issueKey: 'OTHER-1' })).toBe('TWIN-2');
});
it('rejects malformed keys before calling Jira', async () => {
  await expect(resolveIssueTarget({}, { issueKey: '../admin' })).rejects.toThrow();
  expect(mocks.readIssue).not.toHaveBeenCalled();
});
it('does not expose issues the user cannot read', async () => {
  mocks.readIssue.mockRejectedValue(new Error('Forbidden'));
  await expect(resolveIssueTarget({}, { issueKey: 'TWIN-1' })).rejects.toThrow('Forbidden');
});
