// viral-hunt / score.mjs
// 用途：给 samples.jsonl 打分，筛出「素人爆款」，输出报告和 candidates.jsonl
// 跑法：node "<技能目录>/viral-hunt/score.mjs" [--ratio 20] [--followers 3000] [--months 36]

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(SKILL_DIR, "data");
mkdirSync(DATA, { recursive: true });

const argv = process.argv.slice(2);
const arg = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 ? Number(argv[i + 1]) : d;
};
const MIN_RATIO = arg("--ratio", 20);
const MAX_FOLLOWERS = arg("--followers", 3000);
const YOUNG_MONTHS = arg("--months", 36);
const now = new Date();

const FILE = join(DATA, "samples.jsonl");
if (!existsSync(FILE)) {
  console.error("缺少 data/samples.jsonl，先跑 enrich.mjs");
  process.exit(2);
}

const rawRows = readFileSync(FILE, "utf8").replace(/^\uFEFF/, "").split("\n").filter(Boolean).map((l) => JSON.parse(l));
// 同一个帖子可能被不同关键词重复补全，按 url 去重，保留点赞更高的那条
const dedup = new Map();
for (const r of rawRows) {
  const k = r.url || r.status;
  const prev = dedup.get(k);
  if (!prev || (r.likes || 0) > (prev.likes || 0)) dedup.set(k, r);
}
const rows = [...dedup.values()];
const dupRemoved = rawRows.length - rows.length;

const monthsSince = (joined) => {
  if (!joined) return null;
  const d = new Date(joined);
  if (isNaN(d)) return null;
  return Math.round((now - d) / (1000 * 60 * 60 * 24 * 30.44));
};

// 判据说明：粉丝数就是最强的「没拿到过分发」证据。
// 一个号注册 4 年、发过七千条还只有 172 粉，说明平台从没给过他量，这依然是素人。
// 注册时长只用来标注「新号」还是「老号终于破圈」，不当硬门槛。
const scored = rows.map((r) => {
  const m = monthsSince(r.joined);
  const ratio = r.followers ? r.likes / r.followers : 0;
  const passRatio = ratio >= MIN_RATIO;
  const passFollowers = (r.followers ?? 1e9) <= MAX_FOLLOWERS;
  const isGrass = passRatio && passFollowers;
  return {
    ...r,
    ratio: +ratio.toFixed(1),
    bookmark_rate: r.likes ? +(r.bookmarks / r.likes).toFixed(2) : 0,
    months: m,
    tier: isGrass ? (m !== null && m <= YOUNG_MONTHS ? "素人·新号" : "素人·老号破圈")
        : ratio >= 5 ? "强爆款" : "常规",
    is_grassroots: isGrass,
  };
});

scored.sort((a, b) => b.ratio - a.ratio);
const grass = scored.filter((r) => r.is_grassroots);

writeFileSync(join(DATA, "scored.jsonl"), scored.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
writeFileSync(join(DATA, "candidates.jsonl"), grass.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");

console.log(`样本 ${scored.length}${dupRemoved ? `（已去重 ${dupRemoved} 条）` : ""} · 素人爆款 ${grass.length} · 门槛：倍数≥${MIN_RATIO} 且 粉丝≤${MAX_FOLLOWERS}\n`);
console.log("倍数   点赞    收藏   收藏率  粉丝    注册    判定      @handle");
for (const r of scored.slice(0, 30)) {
  const line = [
    String(r.ratio).padStart(6) + "x",
    String(r.likes).padStart(7),
    String(r.bookmarks ?? 0).padStart(6),
    String(r.bookmark_rate ?? "-").padStart(5),
    String(r.followers ?? "-").padStart(7),
    String(r.months ?? "-").padStart(4) + "月",
    r.tier.padEnd(8),
    "@" + r.handle,
  ].join(" ");
  console.log(line);
}
console.log(`\n候选已写：${join(DATA, "candidates.jsonl")}`);
