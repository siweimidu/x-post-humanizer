// viral-hunt / classify.mjs
// 用途：给素人爆款自动归类，看十二型的真实分布，验证哪些型真的产出高倍数
// 跑法：node "<技能目录>/viral-hunt/classify.mjs"

import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const F = join(SKILL, "data", "candidates.jsonl");
if (!existsSync(F)) { console.log("缺少 candidates.jsonl"); process.exit(0); }

const rows = readFileSync(F, "utf8").replace(/^\uFEFF/, "").split("\n").filter(Boolean).map((l) => {
  try { return JSON.parse(l); } catch { return null; }
}).filter(Boolean);

const RULES = [
  { name: "回复区", test: (t) => /^@[A-Za-z0-9_]+/.test(t.trim()) },
  { name: "跨国对立", test: (t) => /(中国|日本|韩国|欧美|西方|外国人|东亚|中日韩).{0,20}(不要|凭什么|规|审美|标准)/.test(t) },
  { name: "禁止式劝阻", test: (t) => /(千万别|不要|劝你|别去|别买)/.test(t) },
  { name: "自嘲/自贬", test: (t) => /(我(也|真|就|不)|傻逼|丢人|废物|丢脸)/.test(t) },
  { name: "共同幻想", test: (t) => /(想象|以后|如果有一天|恨不得)/.test(t) },
  { name: "工具/清单", test: (t) => /(https?:\/\/|\d+\s*(个|条|种|款)|收藏|整理)/.test(t) },
  { name: "开发者自述", test: (t) => /(我是.{0,8}开发者|我做了|我做了一个|上线了)/.test(t) },
  { name: "小众怒点", test: (t) => /(怒点|烦死|受不了|最讨厌|看不惯|忍不了)/.test(t) },
  { name: "场景对话", test: (t) => /(「|"|：\s*\n|他说|她说|跟我说)/.test(t) },
  { name: "AI 议题", test: (t) => /(AI|人工智能|GPT|Claude|生成)/i.test(t) },
];

const tagged = rows.map((r) => {
  const t = r.text || "";
  const hits = RULES.filter((x) => x.test(t)).map((x) => x.name);
  return { ...r, types: hits.length ? hits : ["其它"] };
});

const stat = new Map();
for (const r of tagged) {
  for (const ty of r.types) {
    const s = stat.get(ty) || { n: 0, likes: 0, sumRatio: 0, top: null };
    s.n++;
    s.likes += r.likes || 0;
    s.sumRatio += r.ratio || 0;
    if (!s.top || (r.ratio || 0) > (s.top.ratio || 0)) s.top = r;
    stat.set(ty, s);
  }
}

console.log(`素人爆款 ${tagged.length} 条 · 多标签（一条可命中多型）\n`);
console.log("型".padEnd(12) + "数量".padStart(5) + "占比".padStart(8) + "均倍数".padStart(9) + "最高倍数".padStart(10) + "  最高样本");
console.log("-".repeat(78));
for (const [name, s] of [...stat.entries()].sort((a, b) => b[1].n - a[1].n)) {
  const pct = ((s.n / tagged.length) * 100).toFixed(0) + "%";
  const avg = (s.sumRatio / s.n).toFixed(0) + "x";
  const top = (s.top.ratio || 0).toFixed(0) + "x";
  console.log(name.padEnd(12) + String(s.n).padStart(5) + pct.padStart(8) + avg.padStart(9) + top.padStart(10) + "  @" + s.top.handle + " " + (s.top.text || "").slice(0, 24).replace(/\n/g, " "));
}
console.log("\n注：一条样本可同时命中多型（比如回复 + 跨国对立），所以占比总和大于 100%。");
