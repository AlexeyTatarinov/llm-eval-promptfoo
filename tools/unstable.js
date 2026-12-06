// Lists questions whose result changed between repeated runs in a Promptfoo CSV export.
// Usage: node tools/unstable.js path/to/results.csv
// Requires only Node.js. Export the CSV with: promptfoo eval --repeat 5 -o results.csv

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

// 95% Wilson confidence interval for k passes out of n runs.
function wilson(k, n) {
  const z = 1.96, p = k / n;
  const d = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

const file = process.argv[2];
if (!file) { console.error('Usage: node tools/unstable.js path/to/results.csv'); process.exit(1); }

const rows = parseCsv(fs.readFileSync(file, 'utf8')).filter(r => r.length > 1);
const header = rows[0];
const col = name => header.indexOf(name);
const iStatus = col('Status');
const iAnswer = col('answer');
const iChoices = col('choices');
// The model output is the column right after "answer" in the Promptfoo export.
const iOutput = iAnswer + 1;

const groups = new Map();
let errors = 0;
for (const r of rows.slice(1)) {
  if (r[iStatus] === 'ERROR') errors++;
  const key = r[0] + '||' + (iChoices >= 0 ? r[iChoices] : '');
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(r);
}

console.log(`Rows: ${rows.length - 1}, questions: ${groups.size}, ERROR rows: ${errors}`);
if (errors > 0) console.log('WARNING: ERROR rows are failed requests, not wrong answers. Fix them before reading the results.');

let unstable = 0, always = 0, never = 0;
for (const [, g] of groups) {
  const passes = g.filter(r => r[iStatus] === 'PASS').length;
  if (passes === g.length) { always++; continue; }
  if (passes === 0) { never++; continue; }
  unstable++;
  const [lo, hi] = wilson(passes, g.length);
  console.log(`\n${g[0][0]}`);
  console.log(`  passed ${passes}/${g.length}, 95% CI ${(lo * 100).toFixed(1)}%-${(hi * 100).toFixed(1)}%`);
  for (const r of g) console.log(`  ${r[iStatus]} | ${r[iOutput].replace(/\s+/g, ' ').trim()}`);
}
console.log(`\nAlways passed: ${always}, never passed: ${never}, unstable: ${unstable}`);
