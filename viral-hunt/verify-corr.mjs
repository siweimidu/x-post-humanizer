// 验证「藏率与倍数」到底正相关还是负相关
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const SKILL = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const p = join(SKILL, "data", "candidates.jsonl");
const rows = readFileSync(p, "utf8").replace(/^\uFEFF/, "").split("\n").filter(Boolean).map((l) => JSON.parse(l));

const xs = rows.map((r) => r.bookmark_rate).filter((v) => typeof v === "number");
const ys = rows.map((r) => r.ratio).filter((v) => typeof v === "number");
const n = Math.min(xs.length, ys.length);

function pearson(a, b) {
  const n = a.length;
  const ma = a.reduce((s, v) => s + v, 0) / n;
  const mb = b.reduce((s, v) => s + v, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return num / Math.sqrt(da * db);
}

console.log(`样本 ${n} 条`);
console.log(`Pearson(藏率, 倍数) = ${pearson(xs, ys).toFixed(3)}`);

// 对数变换后再算（倍数分布极度右偏）
const logY = ys.map((v) => Math.log(v));
console.log(`Pearson(藏率, ln倍数) = ${pearson(xs, logY).toFixed(3)}`);

// 排名相关（Spearman）
function rank(arr) {
  const idx = arr.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(arr.length);
  idx.forEach(([, i], k) => (r[i] = k + 1));
  return r;
}
console.log(`Spearman(藏率, 倍数) = ${pearson(rank(xs), rank(ys)).toFixed(3)}`);

console.log("\n【分组明细】");
const buckets = [
  { name: "藏率=0", test: (v) => v === 0 },
  { name: "0<藏率<0.1", test: (v) => v > 0 && v < 0.1 },
  { name: "0.1-0.3", test: (v) => v >= 0.1 && v < 0.3 },
  { name: "0.3-0.6", test: (v) => v >= 0.3 && v < 0.6 },
  { name: "≥0.6", test: (v) => v >= 0.6 },
];
for (const b of buckets) {
  const g = rows.filter((r) => b.test(r.bookmark_rate));
  if (!g.length) continue;
  const avg = g.reduce((s, r) => s + r.ratio, 0) / g.length;
  const med = [...g].sort((a, b2) => a.ratio - b2.ratio)[Math.floor(g.length / 2)].ratio;
  const avgLikes = g.reduce((s, r) => s + r.likes, 0) / g.length;
  console.log(`  ${b.name.padEnd(12)} n=${String(g.length).padStart(3)}  均倍数 ${avg.toFixed(0).padStart(5)}×  中位 ${med.toFixed(0).padStart(4)}×  均点赞 ${avgLikes.toFixed(0)}`);
}

// 剔除极端值后再看
const clip = rows.filter((r) => r.ratio <= 500);
console.log(`\n剔除倍数>500 的 ${rows.length - clip.length} 条后：`);
console.log(`  Pearson(藏率, 倍数) = ${pearson(clip.map((r) => r.bookmark_rate), clip.map((r) => r.ratio)).toFixed(3)}`);
console.log(`  Pearson(藏率, ln倍数) = ${pearson(clip.map((r) => r.bookmark_rate), clip.map((r) => Math.log(r.ratio))).toFixed(3)}`);
