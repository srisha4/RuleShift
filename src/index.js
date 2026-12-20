import Resolver from "@forge/resolver";
import { kvs, WhereConditions } from "@forge/kvs";
import api, { route } from "@forge/api";
import { randomUUID } from "node:crypto";
import { extract, rules } from "./policy";

const resolver = new Resolver();
async function ticket(context) {
  const id = String(context.extension?.issue?.id || "");
  if (!context.accountId || !/^\d+$/.test(id)) throw new Error("Open a Jira ticket.");
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${id}?fields=summary,description`);
  if (!res.ok) throw new Error("Cannot read this issue.");
  const data = await res.json();
  if (String(data.id) !== id) throw new Error("Issue changed.");
  return {prefix:"rs.v1."+id+".", key:data.key, pair:extract(data.fields)};
}

resolver.define("history", async ({context}) => {
  const {prefix,key,pair} = await ticket(context);
  const page = await kvs.query().where("key",WhereConditions.beginsWith(prefix)).limit(10).getMany();
  return {key, pair, rows:page.results.map(item => item.value)};
});

resolver.define("record", async ({context,payload}) => {
  const {prefix,key,pair} = await ticket(context);
  if (!pair || key !== payload.key || JSON.stringify(pair) !== JSON.stringify(payload.pair))
    return {error:"The source rule changed. Read the Jira ticket again."};
  const [kind,from,to]=pair;
  const a=Number(from), b=Number(to);
  if (![a,b].every(n=>Number.isInteger(n)&&n>0&&n<1e9) || a===b || !["old","new"].includes(payload.pick))
    return {error:"Please check the limits and select a transition."};
  const old=payload.pick==="old", limit=old?a:b, r=rules[kind];
  const now=Date.now(), id=randomUUID();
  const row={id, pair, when:new Date(now).toISOString(), choice:r.options[old?0:1],
    draft:r.draft(old,limit,b), tests:r.tests(limit)};
  // Separate keys avoid overwriting another teammate's decision. Newest sorts first.
  await kvs.set(prefix+String(9999999999999-now).padStart(13,"0")+"."+id,row);
  return {row};
});
export const handler = resolver.getDefinitions();
