// viral-hunt / deep-distill.mjs
// 用途：把「爆点特征」量化，验证哪些元素真的和倍数相关（而不是看起来相关）
// 跑法：node "<技能目录>/viral-hunt/deep-distill.mjs"

import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const F = join(SKILL, "data", "candidates.jsonl");
if (!existsSync(F)) { console.log("缺少 candidates.jsonl"); process.exit(0); }

const rows = readFileSync(F, "utf8").replace(/^\uFEFF/, "").split("\n").filter(Boolean).map((l) => {
  try { return JSON.parse(l); } catch { return null; }
}).filter(Boolean);

// 只看有文本的
const data = rows.filter((r) => (r.text || "").trim().length > 5);

const FEATURES = {
  "以@开头(回复)": (t) => /^@[A-Za-z0-9_]/.test(t.trim()),
  "含引号对话": (t) => /「|"|『|“/.test(t),
  "含具体数字": (t) => /\d/.test(t),
  "含问号": (t) => /[？?]/.test(t),
  "含感叹": (t) => /[！!]/.test(t),
  "出现'我'": (t) => /我/.test(t),
  "出现'你'": (t) => /你/.test(t),
  "出现'他们/她们'": (t) => /他们|她们|它们/.test(t),
  "含脏话/粗口": (t) => /傻逼|他妈|操|妈的|草|尼玛|jb|鸡巴|贱|狗/.test(t),
  "含群体词": (t) => /男人|女人|男生|女生|中国人|日本人|韩国人|外国人|东亚|欧美|父母|老板|同事|粉丝/.test(t),
  "含时间锚点": (t) => /今天|昨天|去年|今年|小时候|那天|后来|以前|以后/.test(t),
  "含具体场所": (t) => /公司|学校|地铁|医院|婚礼|会议室|教室|食堂|车里|床上|群里/.test(t),
  "多行(>=4行)": (t) => t.split("\n").filter((x) => x.trim()).length >= 4,
  "单行或两行": (t) => t.split("\n").filter((x) => x.trim()).length <= 2,
  "含emoji": (t) => /\p{Extended_Pictographic}/u.test(t),
  "含转折词": (t) => /但是|但|然而|结果|其实|没想到|反而/.test(t),
  "含'千万/别'": (t) => /千万|别|不要|劝你/.test(t),
  "含'想象'": (t) => /想象|假如|如果/.test(t),
  "含自我贬低": (t) => /我不是|我不算|我也|我真|傻逼|废物|丢人/.test(t),
  "含对比": (t) => /比|不如|像.*一样|跟.*似的/.test(t),
  "结尾有emoji": (t) => /\p{Extended_Pictographic}\s*$/u.test(t.trim()),
};

const N = data.length;
const medRatio = [...data].sort((a, b) => a.ratio - b.ratio)[Math.floor(N / 2)].ratio;

console.log(`样本 ${N} 条 · 倍数中位 ${medRatio.toFixed(1)}×\n`);
console.log("特征".padEnd(20) + "出现".padStart(6) + "占比".padStart(7) + "有该特征均倍数".padStart(14) + "无该特征均倍数".padStart(14) + "倍数提升");
console.log("-".repeat(78));

const out = [];
for (const [name, test] of Object.entries(FEATURES)) {
  const yes = data.filter((r) => test(r.text));
  const no = data.filter((r) => !test(r.text));
  if (yes.length < 5) continue;
  const avgY = yes.reduce((s, r) => s + r.ratio, 0) / yes.length;
  const avgN = no.length ? no.reduce((s, r) => s + r.ratio, 0) / no.length : 0;
  const lift = avgN ? avgY / avgN : 0;
  out.push({ name, n: yes.length, pct: (yes.length / N) * 100, avgY, avgN, lift });
}
out.sort((a, b) => b.lift - a.lift);
for (const o of out) {
  console.log(
    o.name.padEnd(20) +
    String(o.n).padStart(6) +
    (o.pct.toFixed(0) + "%").padStart(7) +
    (o.avgY.toFixed(0) + "×").padStart(14) +
    (o.avgN.toFixed(0) + "×").padStart(14) +
    ("×" + o.lift.toFixed(2)).padStart(9)
  );
}

console.log("\n【长度与倍数的关系】");
const buckets = [
  { name: "≤50 字", test: (t) => t.length <= 50 },
  { name: "51-100 字", test: (t) => t.length > 50 && t.length <= 100 },
  { name: "101-200 字", test: (t) => t.length > 100 && t.length <= 200 },
  { name: "201-400 字", test: (t) => t.length > 200 && t.length <= 400 },
  { name: ">400 字", test: (t) => t.length > 400 },
];
for (const b of buckets) {
  const g = data.filter((r) => b.test(r.text));
  if (!g.length) continue;
  const avg = g.reduce((s, r) => s + r.ratio, 0) / g.length;
  const max = Math.max(...g.map((r) => r.ratio));
  const med = [...g].sort((a, b2) => a.ratio - b2.ratio)[Math.floor(g.length / 2)].ratio;
  console.log(`  ${b.name.padEnd(12)} n=${String(g.length).padStart(3)}  均 ${avg.toFixed(0)}×  中位 ${med.toFixed(0)}×  最高 ${max.toFixed(0)}×`);
}

console.log("\n【收藏率与倍数的关系】");
const br = [
  { name: "藏率<0.1(情绪型)", test: (r) => r.bookmark_rate < 0.1 },
  { name: "0.1-0.3", test: (r) => r.bookmark_rate >= 0.1 && r.bookmark_rate < 0.3 },
  { name: "0.3-0.8", test: (r) => r.bookmark_rate >= 0.3 && r.bookmark_rate < 0.8 },
  { name: "≥0.8(工具型)", test: (r) => r.bookmark_rate >= 0.8 },
];
for (const b of br) {
  const g = data.filter(b.test);
  if (!g.length) continue;
  const avg = g.reduce((s, r) => s + r.ratio, 0) / g.length;
  console.log(`  ${b.name.padEnd(18)} n=${String(g.length).padStart(3)}  均倍数 ${avg.toFixed(0)}×  平均字数 ${(g.reduce((s, r) => s + r.text.length, 0) / g.length).toFixed(0)}`);
}

console.log("\n【粉丝量与倍数的关系】");
const fb = [
  { name: "<100 粉", test: (r) => r.followers < 100 },
  { name: "100-500", test: (r) => r.followers >= 100 && r.followers < 500 },
  { name: "500-1000", test: (r) => r.followers >= 500 && r.followers < 1000 },
  { name: "1000-3000", test: (r) => r.followers >= 1000 },
];
for (const b of fb) {
  const g = data.filter(b.test);
  if (!g.length) continue;
  const avg = g.reduce((s, r) => s + r.ratio, 0) / g.length;
  const avgLikes = g.reduce((s, r) => s + r.likes, 0) / g.length;
  console.log(`  ${b.name.padEnd(12)} n=${String(g.length).padStart(3)}  均倍数 ${avg.toFixed(0)}×  均点赞 ${avgLikes.toFixed(0)}`);
}
