// 对比「高倍数组」与「高赞组」的特征差异：前者是素人破圈，后者是真实传播力
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const SKILL = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const p = join(SKILL, "data", "candidates.jsonl");
const rows = readFileSync(p, "utf8").replace(/^\uFEFF/, "").split("\n").filter(Boolean).map((l) => JSON.parse(l));

const FEATURES = {
  "以@开头(回复)": (t) => /^@[A-Za-z0-9_]/.test(t.trim()),
  "含引号对话": (t) => /「|"|『|“/.test(t),
  "含具体数字": (t) => /\d/.test(t),
  "含问号": (t) => /[？?]/.test(t),
  "含群体词": (t) => /男人|女人|男生|女生|中国人|日本人|韩国人|外国人|东亚|欧美|父母|老板|同事|粉丝/.test(t),
  "含脏话": (t) => /傻逼|他妈|操|妈的|草|尼玛|鸡巴|贱|狗/.test(t),
  "含标签#": (t) => /#\S/.test(t),
  "含链接": (t) => /https?:\/\//.test(t),
  "含emoji": (t) => /\p{Extended_Pictographic}/u.test(t),
  "含转折词": (t) => /但是|但|然而|结果|其实|没想到|反而/.test(t),
  "含'千万/别'": (t) => /千万|别|不要|劝你/.test(t),
  "含'想象'": (t) => /想象|假如|如果/.test(t),
  "含自我贬低": (t) => /我不是|我不算|我也|我真|傻逼|废物|丢人/.test(t),
  "含具体场所": (t) => /公司|学校|地铁|医院|婚礼|会议室|教室|食堂|车里|床上|群里/.test(t),
  "含时间锚点": (t) => /今天|昨天|去年|今年|小时候|那天|后来|以前|以后/.test(t),
  "多行>=4": (t) => t.split("\n").filter((x) => x.trim()).length >= 4,
  "单行或两行": (t) => t.split("\n").filter((x) => x.trim()).length <= 2,
  "正文<=30字": (t) => t.replace(/\s/g, "").length <= 30,
  "正文50-100字": (t) => { const n = t.replace(/\s/g, "").length; return n >= 50 && n <= 100; },
};

const data = rows.filter((r) => (r.text || "").trim().length > 2);
const byRatio = [...data].sort((a, b) => b.ratio - a.ratio).slice(0, 100);
const byLikes = [...data].sort((a, b) => b.likes - a.likes).slice(0, 100);
const overlap = new Set(byRatio.map((r) => r.url || r.status));
const both = byLikes.filter((r) => overlap.has(r.url || r.status)).length;

console.log(`样本 ${data.length} 条`);
console.log(`高倍数 Top100 平均：${(byRatio.reduce((s, r) => s + r.ratio, 0) / 100).toFixed(0)}× / ${(byRatio.reduce((s, r) => s + r.likes, 0) / 100).toFixed(0)}赞 / ${(byRatio.reduce((s, r) => s + r.followers, 0) / 100).toFixed(0)}粉`);
console.log(`高赞   Top100 平均：${(byLikes.reduce((s, r) => s + r.ratio, 0) / 100).toFixed(0)}× / ${(byLikes.reduce((s, r) => s + r.likes, 0) / 100).toFixed(0)}赞 / ${(byLikes.reduce((s, r) => s + r.followers, 0) / 100).toFixed(0)}粉`);
console.log(`两组重叠：${both} 条（${both}%）\n`);

const rate = (g, test) => g.filter((r) => test(r.text)).length;
console.log("特征".padEnd(18) + "高倍数组".padStart(10) + "高赞组".padStart(10) + "差值");
console.log("-".repeat(50));
const diffs = [];
for (const [name, test] of Object.entries(FEATURES)) {
  const a = rate(byRatio, test);
  const b = rate(byLikes, test);
  diffs.push({ name, a, b, d: b - a });
}
diffs.sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
for (const d of diffs) {
  const bar = d.d > 0 ? "+" : "";
  console.log(d.name.padEnd(18) + String(d.a).padStart(10) + String(d.b).padStart(10) + (bar + d.d).padStart(8));
}

console.log("\n【高赞 Top20 的账号与内容】");
byLikes.slice(0, 20).forEach((r, i) => {
  console.log(`${String(i + 1).padStart(2)}. ${String(r.likes).padStart(7)}赞 ${String(r.followers).padStart(5)}粉 ${String(r.ratio).padStart(6)}x 藏${String(r.bookmark_rate).padEnd(5)} ${(r.text || "").slice(0, 34).replace(/\n/g, " ")}`);
});
