// viral-hunt / harvest.mjs
// 用途：用已登录的 ego-browser 打开 X 搜索页，滚动采集帖子卡片，落盘到 data/index.jsonl
// 跑法：ego-browser nodejs -e "await import('file:///<技能目录>/viral-hunt/harvest.mjs')"
//
// 说明：X 已移除 data-testid，这里靠 div[role="article"] + aria-label 的互动数提取。
// fxtwitter 的搜索接口 2026-12 起返回 503，所以搜索必须走浏览器，不能走 API。

const fs = await import("node:fs");
const path = await import("node:path");
const { fileURLToPath } = await import("node:url");

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(SKILL_DIR, "data");
fs.mkdirSync(DATA_DIR, { recursive: true });
const INDEX = path.join(DATA_DIR, "index.jsonl");

// 关键词：钩子词 + 互动门槛。想换方向就改这里
const KEYWORDS = [
  "我用 AI min_faves:1000",
  "整理了 min_faves:2000",
  "千万别 min_faves:2000",
  "建议 min_faves:2000",
  "免费 min_faves:2000",
  "副业 min_faves:1500",
  "一个晚上 min_faves:1000",
  "我是怎么 min_faves:1000",
];

const ROUNDS = 12;       // 每个关键词滚多少屏
const SETTLE = 2200;     // 每屏等待毫秒

const task = await useTaskSpace("x-viral-hunt");
const page = task.page("p1");

const EXTRACT = () => {
  const arts = Array.from(document.querySelectorAll('div[role="article"]'));
  const parseCounts = (label) => {
    const m = label.match(
      /([\d,]+)\s*条回复[、,]\s*([\d,]+)\s*转帖[、,]\s*([\d,]+)\s*次点赞(?:[、,]\s*([\d,]+)\s*次收藏)?/
    );
    if (!m) return null;
    const n = (s) => (s ? Number(s.replace(/,/g, "")) : 0);
    return { replies: n(m[1]), retweets: n(m[2]), likes: n(m[3]), bookmarks: n(m[4]) };
  };
  const rows = [];
  for (const a of arts) {
    const txt = a.innerText || "";
    if (txt.includes("广告") && txt.length < 120) continue;
    const statusA = Array.from(a.querySelectorAll('a[href*="/status/"]'))
      .map((x) => x.getAttribute("href"))
      .find((h) => /^\/[A-Za-z0-9_]+\/status\/\d+$/.test(h || ""));
    if (!statusA) continue;
    let counts = null;
    for (const el of a.querySelectorAll("[aria-label]")) {
      const c = parseCounts(el.getAttribute("aria-label") || "");
      if (c) { counts = c; break; }
    }
    if (!counts) continue;
    const textEl = a.querySelector("div[lang]");
    const lines = txt.split("\n").map((s) => s.trim()).filter(Boolean);
    const dm = txt.match(/(\d+\s*月\s*\d+\s*日|昨天|\d+\s*小时|\d+\s*分钟|刚刚)/);
    rows.push({
      handle: statusA.split("/")[1],
      status: "https://x.com" + statusA,
      name: lines[0] || "",
      date_text: dm ? dm[1] : "",
      lang: textEl?.getAttribute("lang") || "",
      text: (textEl?.innerText || "").trim(),
      ...counts,
    });
  }
  return rows;
};

const seen = new Set();
if (fs.existsSync(INDEX)) {
  for (const l of fs.readFileSync(INDEX, "utf8").split("\n")) {
    if (!l.trim()) continue;
    try { seen.add(JSON.parse(l).status); } catch {}
  }
}
console.log("已有索引:", seen.size);

const fresh = new Map();
for (const kw of KEYWORDS) {
  await page.goto("https://x.com/search?q=" + encodeURIComponent(kw) + "&f=top");
  await new Promise((r) => setTimeout(r, 4500));
  let stagnant = 0;
  for (let i = 0; i < ROUNDS; i++) {
    let batch = [];
    try { batch = await page.evaluate(EXTRACT); } catch { batch = []; }
    let added = 0;
    for (const r of batch) {
      if (seen.has(r.status) || fresh.has(r.status)) continue;
      fresh.set(r.status, r);
      added++;
    }
    if (added === 0) stagnant++; else stagnant = 0;
    if (stagnant >= 3) break;
    await page.evaluate(() => window.scrollBy(0, document.body.scrollHeight * 0.9));
    await new Promise((r) => setTimeout(r, SETTLE));
  }
  console.log(`[${kw}] 累计新增 ${fresh.size}`);
}

if (fresh.size) {
  fs.appendFileSync(INDEX, Array.from(fresh.values()).map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
}
console.log("SAVED", INDEX, "新采", fresh.size, "总计", seen.size + fresh.size);
