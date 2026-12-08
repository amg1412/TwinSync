import { issueKeySchema } from './model';
import { readIssue } from './atlassian';

export async function resolveIssueTarget(
  context: { extension?: { issue?: { key?: string } } },
  payload: Record<string, unknown>,
) {
  // The issue panel stays attached to its issue. The standalone page lets users
  // select a key, but every operation still checks their live Jira access.
  const key = issueKeySchema.parse(context.extension?.issue?.key ?? payload.issueKey);
  return (await readIssue(key)).key;
}
