// viral-hunt / enrich.mjs
// 用途：把 data/index.jsonl 里点赞过线的帖子，用 x-agent-reader 单帖接口补全全文、收藏数、作者粉丝数
//       （fxtwitter 的搜索/时间线/主页接口已 503/404，但单帖 /2/status 仍可用，一个接口给全所有字段）
// 跑法：node "<技能目录>/viral-hunt/enrich.mjs" [--min-likes 1000] [--limit 40]

import { exec } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, appendFileSync, mkdirSync } from "node:fs";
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
const MIN_LIKES = arg("--min-likes", 1000);
const LIMIT = arg("--limit", 40);
const CONCURRENCY = arg("--concurrency", 5);

const run = (cmd) =>
  new Promise((res, rej) =>
    exec(cmd, { timeout: 60000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) =>
      err ? rej(err) : res(stdout)
    )
  );

// 固定并发的工人池；写入用 appendFileSync，天然串行安全
async function pool(items, limit, worker) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const it = items[i++];
        try { await worker(it); } catch {}
      }
    })
  );
}

const INDEX = join(DATA, "index.jsonl");
const DETAIL = join(DATA, "samples.jsonl");
if (!existsSync(INDEX)) {
  console.error("缺少 data/index.jsonl，先跑 harvest.mjs");
  process.exit(2);
}

const done = new Set();
if (existsSync(DETAIL)) {
  for (const l of readFileSync(DETAIL, "utf8").replace(/^\uFEFF/, "").split("\n")) {
    if (!l.trim()) continue;
    try { done.add(JSON.parse(l).url); } catch {}
  }
}

const rows = readFileSync(INDEX, "utf8").replace(/^\uFEFF/, "").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const todo = rows
  .filter((r) => (r.likes || 0) >= MIN_LIKES && !done.has(r.status))
  .sort((a, b) => b.likes - a.likes)
  .slice(0, LIMIT);

console.log(`候选 ${todo.length} 条（已有样本 ${done.size}，阈值 ${MIN_LIKES}）`);

let ok = 0, fail = 0;
await pool(todo, CONCURRENCY, async (r) => {
  try {
    const out = await run(`x-agent-reader x status "${r.status}" --json`);
    const j = JSON.parse(out);
    if (!j.ok) { fail++; console.log("FAIL", r.status, String(j.error).slice(0, 60)); return; }
    const s = j.data.status;
    const a = j.data.author;
    const rec = {
      url: r.status,
      handle: a.screen_name,
      name: a.name,
      followers: a.followers,
      following: a.following,
      statuses: a.statuses,
      joined: a.joined,
      description: a.description,
      likes: s.likes,
      reposts: s.reposts,
      replies: s.replies,
      bookmarks: s.bookmarks,
      quotes: s.quotes,
      views: s.views,
      ratio: a.followers ? +(s.likes / a.followers).toFixed(1) : null,
      bookmark_rate: s.likes ? +(s.bookmarks / s.likes).toFixed(2) : null,
      lang: s.lang,
      created_at: s.created_at,
      text: s.text,
      media: Array.isArray(s.media)
        ? s.media.map((m) => m?.type).filter(Boolean)
        : s.media?.type ? [s.media.type] : [],
      is_note: s.is_note_tweet,
    };
    appendFileSync(DETAIL, JSON.stringify(rec) + "\n", "utf8");
    ok++;
    console.log(`OK @${rec.handle} ${rec.followers}粉 ${rec.likes}赞 倍数${rec.ratio}x 收藏率${rec.bookmark_rate}`);
  } catch (e) {
    fail++;
    console.log("ERR", r.status, String(e).slice(0, 100));
  }
});
console.log(`完成：成功 ${ok}，失败 ${fail}，样本库累计 ${done.size + ok}`);
