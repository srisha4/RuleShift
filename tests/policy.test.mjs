import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extract, rules } from '../src/policy.js';

const cases=[
["We currently allow 1,000 requests per minute. We will allow 300 requests per minute.","api 1000 300"],
["We are lowering the API limit from 1,000 to\n300 requests per minute.","api 1000 300"],
["Storage limit 15 GB to 5 days"],
["API limit 30 to 15 days"],
["API limit 1000 to 500 RPM or 300 RPM"],
["We are lowering the API limit from 1,000 to 300 requests per minute per client.","api 1000 300"],
['API rate limit: 1000 to 300 requests per minute','api 1000 300'],
['Please reduce the API rate limit from 1,000 requests per minute to 300 requests per minute for each client.','api 1000 300'],
['We are lowering the API limit from 1,000 to 300 RPM.','api 1000 300'],
['API limit: 1000 requests/min → 300 requests/min','api 1000 300'],
['The free cloud storage allowance will drop from 15 GB to 5 GB per account.','storage 15 5'],
['Increase storage from 5GB to 15 gigabytes.','storage 5 15'],
['We are shortening the customer return window from 45 days to 21 days after delivery.','returns 45 21'],
['Return policy: 30 -> 14 days','returns 30 14'],
['Return period: 30 days to 14','returns 30 14'],
['Current limit: 1,000 requests/min\nProposed limit: 300 RPM','api 1000 300','Reduce API rate limits'],
['Current: 15 GB. New: 5 GB.','storage 15 5','Cloud storage'],
['We will reduce it from 45 to 21 days.','returns 45 21','Update customer return policy'],
['API limit: 1000 to 300 RPM\nAPI limit: 1000 to 500 RPM'],
['API limit: 1000 to 300 or 500 RPM'],
['API limit: 1000 to 300 RPM. Storage quota: 15 to 5 GB.'],
['API limit: 1000 to 300 requests per second'],
['Do not reduce the API limit from 1000 to 300 RPM.'],
['API rate limit: 300 RPM'],
['Return window: 30 to 14 business days'],
['Storage quota: 15.5 to 5 GB'],
['Storage limit: 15 GB to 5 TB'],
['Reduce the return period from 14 to 30 days'],
['Return window: 30 to 30 days'],
['The delivery window changed from 10 to 5 days.'],
['Increase storage from 1 to 5 GB or 10 GB.'],
['Storage quota: 0 to 5 GB'],
['API limit: 1000 to 300 RPM\nTarget: 500 RPM'],
['API limit: 1000 to 300 RPM','api 1000 300','API limit: 1000 to 300 RPM']
];
const invalid=["API limit: 1000 to 300 RPM per hour",
  "API limit: 1000 to 300 RPM. Or 500 RPM.",
  "Reduce API limit from -1000 to 300 RPM",
  "API limit: 1 to 300.5 RPM",
  "API limit 1000 to 300 RPM per IP",
  "Free storage quota from 15 GB to 5 GB/month",
  "API limit 1000 to 300 RPM using a sliding window",
  "Return window: 30 days to 14 days after purchase",
  "API rate limit: 1000 to 300 RPM. Do not apply this change.",
  "Change the API limit from 1,000 to 300 requests per minute per tenant.",
  "API limit 1000 to 300 RPM. Alternative: 400 RPM.",
  "Return window 45 to 21 days from order date",
  "Storage limit 15 to 5 GB per file",
  "API rate limit 1000 to 300 RPM. This change was cancelled.",
  "API limit 1000 to 300 RPM. Proposed: 400 to 600 RPM?",
  "API limit: 1000 to 300 RPM. Target: 400 or 500 RPM.",
  "API limit: 1000 to 300 RPM (rolling 60s)",
  "API limit 1,000 to 300 RPM?",
  "Storage limit: 15 to 5.5 GB",
  "Return window 45 days to 0 days"];

for (const [description, expected, summary = ''] of cases) {
  test(description, () => {
    assert.deepEqual(extract({summary, description}), expected ? expected.split(' ') : null);
  });
}
for (const description of invalid) {
  test('Decline unsupported change — ' + description, () => {
    assert.equal(extract({description}), null);
  });
}

test('Jira formatted text keeps a split number and its surrounding sentence together', () => {
  const description = { type: 'doc', content: [{ type: 'paragraph', content: [
    { type: 'text', text: 'Please reduce the API rate limit from ' },
    { type: 'text', text: '1,000', marks: [{type: 'strong'}] },
    { type: 'text', text: ' to 300 requests per minute for each client.' }
  ] }] };
  assert.deepEqual(extract({summary:'Reduce API rate limits', description}), ['api','1000','300']);
});

test('API checks cover the limit, first excess request and next minute', () => {
  assert.deepEqual(rules.api.tests(300), ['Request 300 → allow', 'Request 301 → HTTP 429', 'First request next minute → allow']);
});
test('Returns include the final eligible day', () => {
  assert.deepEqual(rules.returns.tests(21), ['Day 21 → eligible', 'Day 22 → too late']);
});
test('Storage checks retain read access above quota', () => {
  assert.deepEqual(rules.storage.tests(5), ['Upload bringing total to 5 GB → accept', 'Upload bringing total to 6 GB → reject', 'Account already above quota → existing files remain readable']);
});
