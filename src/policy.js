// Jira stores descriptions as nested blocks of formatted text.
function plain(node) {
  if (typeof node === "string") return node;
  if (!node) return "";
  if (node.type === "text") return node.text || "";
  if (node.type === "hardBreak") return "\n";
  const content = (node.content || []).map(plain).join("");
  return content + (["paragraph","heading","codeBlock"].includes(node.type) ? "\n" : "");
}

const rules = {
  returns: {
    title: "Return window", unit: "days", sample: ["45","21","30"],
    pattern: /^return (?:window|period|policy)\s*:?\s*(?:from )?(\d+)(?:\s*days?)?\s*(?:to|→|->)\s*(\d+)\s*days?$/i,
    measure: "Days since delivery at the time of the request",
    question: "An order was placed before the change and delivered afterwards. Which event sets the policy?",
    options: ["Order date", "Delivery date"],
    labels: ["Eligible", "Too late"],
    draft: (old, limit) => "Use the policy at " + (old ? "order placement" : "delivery") + ". For this order, accept returns through day " + limit + " after delivery. Delivery is day 0.",
    tests: n => ["Day " + n + " → eligible", "Day " + (n+1) + " → too late"]
  },
  storage: {
    title: "Storage limit", unit: "GB", sample: ["15","5","12"],
    pattern: /^(?:(?:free|cloud) )?storage (?:limit|quota|cap)\s*:?\s*(?:from )?(\d+)(?:\s*gb)?\s*(?:to|→|->)\s*(\d+)\s*gb$/i,
    measure: "Current storage on an existing account (whole GB)",
    question: "An existing account already has files. When should its new storage limit start?",
    options: ["At next renewal", "Immediately"],
    labels: ["Within quota", "Over quota"],
    draft: (old, limit) => (old ? "Apply the new quota at the next renewal." : "Apply the new quota now.") + " For this account, enforce " + limit + " GB now. Keep existing files accessible. Reject uploads that would exceed the active quota.",
    tests: n => ["Upload bringing total to " + n + " GB → accept", "Upload bringing total to " + (n+1) + " GB → reject", "Account already above quota → existing files remain readable"]
  },
  api: {
    title: "API rate limit", unit: "requests/min", sample: ["1000","500","750"],
    pattern: /^api (?:rate )?limit\s*:?\s*(?:from )?(\d+)(?:\s*requests?(?:\s*(?:per |\/)min(?:ute)?)?)?\s*(?:to|→|->)\s*(\d+)\s*requests?\s*(?:per |\/)min(?:ute)?$/i,
    measure: "Request number in the current fixed minute (start at 1)",
    question: "A client is midway through a one-minute window. When should the new limit take effect?",
    options: ["Next minute", "Immediately"],
    labels: ["Allow", "Rate limit"],
    draft: (old, limit, next) => old
      ? "Keep the current cap of " + limit + " requests per client until this minute ends. Apply " + next + " requests per minute when the counter resets."
      : "Apply " + limit + " requests per minute per client now. Keep the current count. If the client has already reached the limit, reject further requests until the next minute.",
    tests: n => ["Request " + n + " → allow", "Request " + (n+1) + " → HTTP 429", "First request next minute → allow"]
  }
};

// Normalize explicit units, keeping each number attached to its own unit.
// A single named target is insufficient to infer the previous limit.
const units = { api:"rpm", returns:"days", storage:"gb" };
const domainHints = {
  api:/\b(?:api|rate limit\w*|requests?|calls?|rpm)\b/,
  returns:/\b(?:returns?|returning|refunds?)\b/,
  storage:/\b(?:storage|quota|disk space)\b/
};
function normalize(line) {
  return line.toLowerCase().replace(/\s+/g," ").trim()
    .replace(/\b\d{1,3}(?:,\d{3})+\b/g,n=>n.replace(/,/g,""))
    .replace(/(?:->|=>|→|⟶)/g," to ")
    .replace(/(\d)\s*-\s*(?=days?\b|gb\b)/g,"$1 ")
    .replace(/(?:requests?|reqs?|calls?)\s*(?:\/|per |a |each |every )\s*min(?:ute)?\b/g," rpm")
    .replace(/gigabytes?\b/g,"gb").replace(/days?\b/g,"days")
    .replace(/(\d)(rpm|gb|days)\b/g,"$1 $2")
    .replace(/\s+/g," ");
}
const changeWords=/\b(?:reduc\w*|decreas\w*|shorten\w*|cut\w*|lower\w*|rais\w*|increas\w*|extend\w*|expand\w*|chang\w*|updat\w*|mov\w*|drop\w*|shrink\w*|switch\w*|adjust\w*|limit\w*|cap|window|policy|quota|allowance|period|from)\b/;
const excluded=/\b(?:not|never|don't|do not|no longer|cancelled|canceled|rejected|ignore|example|hypothetical|formerly|previously|historical|instead of|between|either|at least|observed|usage|traffic|latency|business days|working days|hours?|weeks?|months?|seconds?|mb|tb|gib)\b|\?/;
const quantity=/(?:^|[^\w.,+\-])(\d{1,9})(?:\s+(rpm|gb|days)\b)?\b/g;
function extract(fields) {
  const entries=new Map();
  const summary=normalize(fields.summary || "");
  const description=plain(fields.description);
  const lines=[summary,...description.replace(/(\bfrom|\bto|→|->|\d)[ \t]*\n[ \t]*(?=\d|to\b|requests?\b|days?\b|gb\b|rpm\b)/gi,"$1 ").split(/\n+/).map(normalize)];
  // Decline competing proposals and explicit cancellations, even when a
  // separate sentence or the Jira title contains a valid-looking pair.
  const context=lines.join(" ").replace(/[’]/g,"'");
  if (/\b(?:do not|don't|never) (?:apply|implement|deploy|change|reduce|increase|roll out|proceed)\b|\b(?:cancelled|canceled|withdrawn|superseded|rejected)\b/.test(context)) return null;
  if (/(?:^|[.;!?]\s*|\s)(?:or|alternative(?:ly)?|option [ab])\b[^.;!?]{0,70}\d/.test(context)) return null;
  const labels={};
  let ambiguous=false;
  function add(kind,a,b) {
    if(!kind || +a<=0 || +b<=0 || +a===+b) {ambiguous=true;return;}
    const pair=[kind,String(+a),String(+b)];
    entries.set(pair.join(":"),pair);
  }
  for(const line of lines) {
    for(const part of line.split(/[;!]|\.(?=\s|$)/)) {
      const s=part.trim();
      if(!s || !/\d/.test(s)) continue;
      if(s.length>5000) return null;
      const nums=Array.from(s.matchAll(quantity));
      const tags=[...new Set(nums.map(n=>n[2]).filter(Boolean))];
      const label=s.match(/^(?:(?:the|we|users|customers|clients|our) )?(current|currently|old|previous|before|new|proposed|target|after|will allow|plan to allow|want to allow|will reduce|will increase)\b/);
      const direction=/\d(?:\s+(?:rpm|gb|days|requests?|calls?))?\s+(?:(?:down|up) )?to\s+\d/.test(s);
      if(!tags.length || (!direction && !label)) continue;
      const kind=Object.keys(units).find(k=>units[k]===tags[0]);
      const hints=Object.keys(domainHints).filter(k=>domainHints[k].test(s));
      if(tags.length!==1 || hints.some(k=>k!==kind)) {ambiguous=true;continue;}
      if(!hints.length && !domainHints[kind].test(summary)) continue;
      if (s.includes("?")) return null;
      if(excluded.test(s)) continue;
      if(/\d[.,]\d|\d\s*%|\b(?:or|alternatively)\b/.test(s)) {ambiguous=true;continue;}
      if(direction) {
        if(nums.length!==2 || !changeWords.test(s+" "+summary) || /\b(?:old|previous|before)\b/.test(s)) {ambiguous=true;continue;}
        const [a,b]=nums.map(n=>n[1]);
        if ((/\b(?:reduc\w*|decreas\w*|shorten\w*|lower\w*|cut|drop\w*)\b/.test(s) && +a<+b) ||
            (/\b(?:increas\w*|extend\w*|rais\w*|expand\w*)\b/.test(s) && +a>+b)) {ambiguous=true;continue;}
        add(kind,a,b);
      } else if(label && nums.length===1) {
        const side=/^(?:current|currently|old|previous|before)$/.test(label[1])?"from":"to";
        const group=labels[kind]||(labels[kind]={});
        if(group[side] && group[side]!==nums[0][1]) ambiguous=true;
        group[side]=nums[0][1];
      }
    }
  }
  for(const [kind,group] of Object.entries(labels)) {
    if(group.from && group.to) add(kind,group.from,group.to);
    else for (const [type,a,b] of entries.values())
      if(kind===type && ((group.from && +group.from!==+a)||(group.to && +group.to!==+b))) ambiguous=true;
  }
  if (ambiguous || entries.size!==1) return null;
  const pair=entries.values().next().value;
  // The generated drafts assume fixed minutes per client, delivery-based
  // returns, and total account storage. Never silently change those semantics.
  const unsupported={
    api:/\b(?:rolling|sliding|token bucket|leaky bucket|global(?:ly)?|shared quota)\b|(?:\bper |\bfor (?:each|every) |\/\s*)(?:ip|tenant|user|key|api key|endpoint|device|account|organization|workspace|project|team)\b/,
    returns:/\b(?:after|from|since|following|starting (?:at|on)) (?:the |a |an )?(?:date of )?(?:purchase|order|ordering|payment|shipment|shipping|dispatch|invoice)\b|\b(?:business|working) days\b/,
    storage:/(?:\bper |\bfor (?:each|every) |\/\s*)(?:file|upload|folder|object|month|year|day|week|request)\b/
  };
  return unsupported[pair[0]].test(context) ? null : pair;
}

export { extract, rules, plain };
