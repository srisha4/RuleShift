## Built by

- Alan Sajith
- Srisha Gouda

RuleShift was jointly designed, developed and tested
by both team members as equal contributors for
Atlassian Codegeist 2026.

# RuleShift

**Find the decisions and tests that need another look when a Jira requirement changes.**

A team agrees to lower its API limit to 500 requests per minute. Later, the Jira ticket changes to 300. A linked frontend task still says 500. RuleShift surfaces both discrepancies in the issue panel and shows which requests would change outcome.

## Try the demo

Use two test work items on a Jira site where the app is installed.

1. Give the first item the description `API rate limit: 1000 to 500 requests per minute`. Open RuleShift, choose **Immediately** and save the decision in RuleShift.
2. Link a second item whose description says `The frontend application should support up to 500 requests per minute.`
3. Change the first description to `Please reduce the API rate limit from 1,000 requests per minute to 300 requests per minute for each client.` Select **Refresh ticket**.
4. Review the saved decision warning. Expand **View evidence** on the linked task to check whether the same client and time window apply.
5. Select **Analyze with RuleShift Advisor** to discuss the rollout in Rovo. Choose a transition in the panel and select **Generate Impact Report** to copy the draft and test cases.

| Comparison | What changes |
| --- | --- |
| Original limit vs proposal | 1,000 → 300 is a 70% decrease. Requests 301–1,000 change outcome. |
| Saved target vs proposal | 500 → 300 affects another 200 request numbers, 301–500. |
| Proposed boundary | Request 300 passes the limiter. Request 301 is throttled in the same fixed minute. |

## Supported changes

| Example Jira description | Decision to make |
| --- | --- |
| Reduce the API limit from 1,000 to 300 requests per minute. | Apply the limit immediately or at the next fixed minute? |
| Shorten the return window from 45 days to 21 days after delivery. | Which policy applies to orders placed before the change and delivered afterward? |
| Reduce the free storage quota from 15 GB to 5 GB per account. | Apply the quota now or at renewal? |

The panel uses deterministic rules to extract one change with positive whole-number limits from the summary and description. It models fixed minutes per client, returns counted from delivery, and whole GB of account storage. Unsupported or ambiguous language can require manual review. Simulations describe expected outcomes under these assumptions. RuleShift does not enforce a policy.

## How it works

- **Jira panel** — `src/frontend/index.jsx` displays the comparison, checks up to five visible linked items, simulates outcomes and prepares a copyable report. A flagged number is a review suggestion. Different limits can be intentional.
- **Policy logic** — `src/policy.js` contains the shared parser, transition drafts and boundary test templates.
- **Decision history** — `src/index.js` checks the current ticket before saving. Forge storage holds decisions by issue ID for the installation. The panel shows up to ten recent records. A saved choice does not establish approval.
- **Rovo** — `src/advisor.js` reads the requested ticket as the current user and retrieves the latest available decision. The panel can send the issue key and flagged references to the agent. Verify AI suggestions against the source tickets.
- **Configuration** — `manifest.yml` defines the issue panel, resolver, agent and read action.

## Local checks

Use Node.js 24 or a compatible newer version with npm. From the project root run

```sh
npm ci
node --test tests/policy.test.mjs
forge lint
```

The Node tests exercise the parser and generated boundary cases offline. Check the panel, storage and Rovo separately on a test site.

## Development deployment

Follow the [Forge setup guide](https://developer.atlassian.com/platform/forge/getting-started/) and sign in with the Forge CLI. You need a Jira test site with installation permissions. The Advisor flow also requires Rovo access.

Contributors to the existing app should keep its app ID. For an independent copy, [register a separate Forge app](https://developer.atlassian.com/platform/forge/cli-reference/register/) in your own checkout before deploying. Keep your new app ID local.

```sh
forge deploy --environment development
forge install --environment development --product Jira --site YOUR-SITE.atlassian.net
```

Replace the site placeholder with your test site. Install once per environment and site. Review any requested permission changes before upgrading.

## Data and permissions

RuleShift uses `read:jira-work` to read Jira work items and `storage:app` for decision history. The app does not edit Jira descriptions or post comments. Saved decisions can be viewed by people with access to the corresponding ticket. Check the audience before sharing a report containing linked ticket references.
