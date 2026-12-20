import api, { route } from "@forge/api";
import { kvs, WhereConditions } from "@forge/kvs";
import { plain, extract } from "./policy";

export async function readTicket(payload) {
  const key = String(payload?.issueKey || "").trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,99}-[1-9][0-9]{0,18}$/.test(key))
    return {error:"Please supply a Jira key such as ABC-123."};
  // Never use app-level authority or a user or storage key provided by the agent.
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${key}?fields=summary,description`);
  console.log("RuleShift ticket reader HTTP status", response.status);
  if (!response.ok) return {error:"Jira could not return this ticket. HTTP "+response.status};
  const issue = await response.json();
  if (!/^\d+$/.test(String(issue.id)) || !issue.fields || issue.key !== key)
    return {error:"Check the current ticket key and try again."};
  const description = plain(issue.fields.description).trim();
  const result = {key, summary:issue.fields.summary, description:description.slice(0,4000),
    truncated:description.length>4000, historyStatus:"No saved decision returned"};
  try {
    const page = await kvs.query().where("key",WhereConditions.beginsWith("rs.v1."+issue.id+".")).limit(1).getMany();
    const entry = page.results[0]?.value;
    if (entry) {
      const pair = extract(issue.fields);
      result.historyStatus = !pair ? "Limits unverified" :
        JSON.stringify(pair)===JSON.stringify(entry.pair) ? "Same limits" : "Limits changed";
      result.savedDecision = {rule:entry.pair, when:entry.when, choice:entry.choice,
        draft:entry.draft, tests:entry.tests};
    }
  } catch {result.historyStatus="History unavailable";}
  return result;
}
