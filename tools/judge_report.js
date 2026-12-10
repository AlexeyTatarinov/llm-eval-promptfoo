// Compares two checks (named metrics "strict" and "judge") in a Promptfoo CSV export
// and separates judge ERRORS (failed API calls, which Promptfoo shows as FAIL) from real verdicts.
// Usage: node tools/judge_report.js path/to/results.csv [judgeMetricName]   (default metric name: judge)
// Needs only Node.js. The config must use `metric: strict` and `metric: judge` on the two assertions.

const fs = require('fs');

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

const file = process.argv[2];
const judgeMetric = process.argv[3] || 'judge';
if (!file) { console.error('Usage: node tools/judge_report.js path/to/results.csv'); process.exit(1); }

const rows = parseCsv(fs.readFileSync(file, 'utf8')).filter(r => r.length > 5);
const h = rows[0];
const iNamed = h.indexOf('Named Scores');
const iReason = h.indexOf('Grader Reason');
const iAnswer = h.indexOf('answer');
const iOutput = iAnswer + 1;
if (iNamed < 0 || iReason < 0) { console.error('Columns "Named Scores" and "Grader Reason" not found.'); process.exit(1); }

const tally = { both_pass: 0, both_fail: 0, strict_only: 0, judge_only: 0 };
let judgeErrors = 0;
const errorCases = [], disagreements = [];

for (const r of rows.slice(1)) {
  let d = {};
  try { d = JSON.parse(r[iNamed] || '{}'); } catch (e) {}
  const s = d.strict === 1, j = d[judgeMetric] === 1;
  const isError = /(^|\n)Error:/.test(r[iReason]);
  const text = (r[0] || '').slice(-160).replace(/\s+/g, ' ');
  const out = (r[iOutput] || '').replace(/\s+/g, ' ').trim();
  if (isError) { judgeErrors++; errorCases.push({ text, out, s }); continue; }
  if (s && j) tally.both_pass++;
  else if (!s && !j) tally.both_fail++;
  else if (s && !j) { tally.strict_only++; disagreements.push({ kind: 'strict passed, judge failed', text, out, reason: r[iReason] }); }
  else { tally.judge_only++; disagreements.push({ kind: 'judge passed, strict failed', text, out, reason: r[iReason] }); }
}

const judged = tally.both_pass + tally.both_fail + tally.strict_only + tally.judge_only;
console.log(`Rows: ${rows.length - 1}`);
console.log(`Judge ERRORS (no verdict, excluded below): ${judgeErrors}`);
console.log(`Judged rows: ${judged}`);
console.log(`  both passed: ${tally.both_pass}`);
console.log(`  both failed: ${tally.both_fail}`);
console.log(`  strict passed, judge failed: ${tally.strict_only}`);
console.log(`  judge passed, strict failed: ${tally.judge_only}`);
if (judged) console.log(`Agreement on judged rows: ${(((tally.both_pass + tally.both_fail) / judged) * 100).toFixed(1)}%`);

if (errorCases.length) {
  console.log('\nRows where the judge call failed (strict verdict shown):');
  for (const e of errorCases) console.log(`  strict ${e.s ? 'PASS' : 'FAIL'} | ...${e.text}\n    answer: ${e.out}`);
  console.log('Re-run the same command to retry them (cached model answers are reused).');
}
if (disagreements.length) {
  console.log('\nReal disagreements (read these by hand):');
  for (const d of disagreements) console.log(`  [${d.kind}] ...${d.text}\n    answer: ${d.out}\n    reason shown by Promptfoo (belongs to the failing check): ${d.reason.replace(/\s+/g, ' ')}`);
}
