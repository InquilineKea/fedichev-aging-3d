// Headless robustness matrix: every claim under every one-at-a-time variant.
import fs from 'node:fs';
import { runMatrix } from '../src/aging/analysis.js';
const n = Number(process.argv[2] || 6000);
const mark = { pass: 'PASS', weak: 'weak', fail: 'FAIL' };
const out = {};
for (const preset of ['stable', 'unstable']) {
  const t0 = Date.now();
  const m = runMatrix(preset, { n, onCell: (row) => {
    console.log(`\n[${preset}] ${row.axis}: ${row.label}  (median ${row.med.toFixed(1)}, 99th pct ${row.q99.toFixed(1)}, tmax ${Number.isFinite(row.tMax) ? row.tMax.toFixed(1) : 'none'})`);
    for (const [id, c] of Object.entries(row.claims)) console.log(`   ${mark[c.grade]}  ${id.padEnd(9)} ${c.text}`);
  } });
  out[preset] = m;
  console.log(`\n${preset}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
fs.mkdirSync(new URL('../results/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../results/robustness.json', import.meta.url), JSON.stringify(out, null, 1));
