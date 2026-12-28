// viral-hunt / distill.mjs
// 用途：统计样本里的可复现特征，输出一份对比报告（素人爆款 vs 其它）
// 跑法：node "<技能目录>/viral-hunt/distill.mjs"

import { readFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(SKILL_DIR, "data");
const FILE = join(DATA, "scored.jsonl");
const SRC = existsSync(FILE) ? FILE : join(DATA, "samples.jsonl");
if (!existsSync(SRC)) {
  console.error("缺少样本，先 enrich + score");
  process.exit(2);
}

const rows = readFileSync(SRC, "utf8").replace(/^\uFEFF/, "").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const isGrass = (r) =>
  r.is_grassroots ?? ((r.followers ?? 1e9) <= 3000 && (r.likes || 0) / Math.max(r.followers || 1, 1) >= 20);

const PATTERNS = {
  "禁止式钩子": /千万别|不要|劝你|建议.{0,8}(别|不)/u,
  "损失厌恶": /不(存|收藏|看|学|码).{0,8}(亏|后悔|错过)|错过(就|这次)|后悔/u,
  "数字承诺": /\d+\s*(个|条|种|步|天|年|页|款)/u,
  "身份筛选": /(尤其是|特别是|专治|只给).{0,12}(的人|的|用)|月薪|岁以|以下的/u,
  "自贬/自嘲": /我(不是|不算|也|真的)|我承认|丢人/u,
  "反常识": /其实|原来|结果|没想到|居然|反而/u,
  "可执行动作": /(发给|复制|粘贴|点开|试试|跑一遍|照着).{0,10}/u,
  "收藏指令": /(收藏|存下|码住|save|เซฟ)/iu,
  "求关注": /(关注我|点个关注|follow me)/iu,
  "emoji 使用": /\p{Extended_Pictographic}/u,
  "问句开头": /^[^。！？\n]{0,40}[？?]/u,
  "清单编号": /^\s*1[.、)]\s/mu,
  "链接直给": /https?:\/\//u,
};

const groupA = rows.filter(isGrass);
const groupB = rows.filter((r) => !isGrass(r));

function stat(group, name) {
  if (!group.length) return "—";
  const re = PATTERNS[name];
  const hit = group.filter((r) => re.test(r.text || "")).length;
  return `${Math.round((hit / group.length) * 100)}% (${hit}/${group.length})`;
}

console.log(`样本总数 ${rows.length} · 素人爆款 ${groupA.length} · 其它 ${groupB.length}\n`);
console.log("特征".padEnd(14) + "素人爆款".padEnd(16) + "其它");
console.log("-".repeat(48));
for (const name of Object.keys(PATTERNS)) {
  console.log(name.padEnd(14) + stat(groupA, name).padEnd(16) + stat(groupB, name));
}

const avg = (g, f) => (g.length ? (g.reduce((s, r) => s + (f(r) || 0), 0) / g.length).toFixed(1) : "—");
console.log("\n均值对比");
console.log("-".repeat(48));
console.log("字数".padEnd(14) + String(avg(groupA, (r) => (r.text || "").length)).padEnd(16) + avg(groupB, (r) => (r.text || "").length));
console.log("收藏率".padEnd(14) + String(avg(groupA, (r) => (r.likes ? r.bookmarks / r.likes : 0))).padEnd(16) + avg(groupB, (r) => (r.likes ? r.bookmarks / r.likes : 0)));
console.log("带媒体比例".padEnd(12) + `${groupA.length ? Math.round((groupA.filter((r) => (r.media || []).length).length / groupA.length) * 100) : 0}%`.padEnd(16) + `${groupB.length ? Math.round((groupB.filter((r) => (r.media || []).length).length / groupB.length) * 100) : 0}%`);

console.log("\n素人爆款清单：");
for (const r of groupA.sort((a, b) => (b.likes || 0) - (a.likes || 0))) {
  console.log(`  ${String(r.likes).padStart(7)}赞 ${String(r.followers).padStart(5)}粉 @${r.handle}  ${(r.text || "").slice(0, 46).replace(/\n/g, " ")}`);
}
