// viral-hunt / kwstats.mjs
// 用途：统计「哪个搜索词带来的素人爆款最多」，用来优化关键词表
// 跑法：node "<技能目录>/viral-hunt/kwstats.mjs"

import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(SKILL, "data");
const rd = (f) => {
  const p = join(DATA, f);
  if (!existsSync(p)) return [];
  return readFileSync(p, "utf8").replace(/^\uFEFF/, "").split("\n").filter(Boolean).map((l) => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean);
};

const idx = rd("index.jsonl");
const grass = new Set(rd("candidates.jsonl").map((r) => r.status || r.url));
const byKw = new Map();

for (const r of idx) {
  const kw = (r.kw || "(未标注)").trim();
  const s = byKw.get(kw) || { total: 0, grass: 0 };
  s.total++;
  if (grass.has(r.status)) s.grass++;
  byKw.set(kw, s);
}

const rows = [...byKw.entries()]
  .map(([kw, s]) => ({ kw, ...s, rate: s.total ? (s.grass / s.total) * 100 : 0 }))
  .sort((a, b) => b.grass - a.grass || b.rate - a.rate);

const marked = rows.filter((r) => r.kw !== "(未标注)");
console.log(`索引 ${idx.length} 条 · 带关键词标记 ${marked.reduce((s, r) => s + r.total, 0)} 条 · 素人 ${grass.size}\n`);
console.log("关键词".padEnd(30) + "索引".padStart(6) + "素人".padStart(6) + "命中率".padStart(8));
console.log("-".repeat(52));
for (const r of rows.slice(0, 25)) {
  console.log(r.kw.slice(0, 28).padEnd(30) + String(r.total).padStart(6) + String(r.grass).padStart(6) + (r.rate.toFixed(1) + "%").padStart(8));
}
if (rows.length > 25) console.log(`… 另有 ${rows.length - 25} 个词`);
console.log("\n提示：只统计 2026-12-28 18:35 之后采集的条目（之前的索引没有 kw 字段）。");
