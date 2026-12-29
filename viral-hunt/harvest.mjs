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

// 关键词从 data/keywords.txt 读，一行一个；KW_FROM / KW_TO 环境变量可分批
const KW_FILE = path.join(DATA_DIR, "keywords.txt");
let KEYWORDS = [
  "千万别 min_faves:2000",
  "整理了 min_faves:2000",
  "我是怎么 min_faves:2000",
];
if (fs.existsSync(KW_FILE)) {
  KEYWORDS = fs
    .readFileSync(KW_FILE, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}
const FROM = Number(process.env.KW_FROM || 0);
const TO = Number(process.env.KW_TO || KEYWORDS.length);
KEYWORDS = KEYWORDS.slice(FROM, TO);

const ROUNDS = Number(process.env.HUNT_ROUNDS || 12);   // 每个关键词滚多少屏
const SETTLE = Number(process.env.HUNT_SETTLE || 2200); // 每屏等待毫秒
console.log(`关键词 ${FROM}–${TO} / ${KEYWORDS.length} 个，${ROUNDS} 轮/词`);

// 空间可能被关闭（会话结束、用户手动关页），不存在就重建，别让整条流水线停在这里
// 上一个 space 跑到 98 个标签页后卡死，换新名字重开
const SPACE = process.env.HUNT_SPACE || "x-viral-hunt-2";
let task;
try {
  task = await useTaskSpace(SPACE);
} catch {
  console.log("任务空间已关闭，新建一个");
  task = await createTaskSpace(SPACE);
}
let page = task.page("p1");

// X 单页刷十几次后渲染器会卡死（evaluate 15s 超时）。
// 关键：不要用 newPage 累积标签页——上一个版本每词开一页，跑到第 98 个页面时整个 space 卡死。
// 复用同一个标签，卡住了就 goto about:blank 重置渲染器。
async function renewPage() {
  try {
    await page.goto("about:blank", { waitUntil: "domcontentloaded" });
    await new Promise((r) => setTimeout(r, 800));
  } catch {}
  return page;
}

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
        kw: "", // 采集后按关键词回填，用于统计每类词的命中率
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
const written = new Set();
for (const kw of KEYWORDS) {
  await renewPage();
  let loaded = false;
  for (let attempt = 1; attempt <= 3 && !loaded; attempt++) {
    try {
      await page.goto("https://x.com/search?q=" + encodeURIComponent(kw) + "&f=top");
      await new Promise((r) => setTimeout(r, Number(process.env.HUNT_GOTO_WAIT || 4500)));
      loaded = true;
    } catch (e) {
      console.log(`  goto 失败（第 ${attempt} 次）：${String(e).slice(0, 60)}`);
      // 连续失败通常是 X 按 IP 限流，切一个节点再试
      if (attempt === 2) {
        try {
          const { execSync } = await import("node:child_process");
          execSync(`node "${path.join(SKILL_DIR, "viral-hunt", "rotate-ip.mjs")}" --group ${process.env.HUNT_ROTATE_GROUP || "Twitter"}`, {
            stdio: "inherit", timeout: 60000, windowsHide: true, shell: "cmd.exe",
          });
        } catch (err) {
          console.log("  换 IP 失败：", String(err).slice(0, 60));
        }
      }
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  if (!loaded) { console.log(`[${kw}] 跳过：页面打不开`); continue; }

  let stagnant = 0;
  let kwNew = 0;
  for (let i = 0; i < ROUNDS; i++) {
    let batch = [];
    try { batch = await page.evaluate(EXTRACT); } catch (e) {
      console.log(`  evaluate 超时，重开页面：${String(e).slice(0, 40)}`);
      try { await renewPage(false); await page.goto("https://x.com/search?q=" + encodeURIComponent(kw) + "&f=top"); await new Promise((r) => setTimeout(r, 4000)); } catch {}
      continue;
    }
    let added = 0;
    for (const r of batch) {
      if (seen.has(r.status) || fresh.has(r.status)) continue;
      fresh.set(r.status, { ...r, kw });
      added++;
    }
    kwNew += added;
    if (added === 0) stagnant++; else stagnant = 0;
    if (stagnant >= 3) break;
    try {
      await page.evaluate(() => window.scrollBy(0, document.body.scrollHeight * 0.9));
    } catch {}
    await new Promise((r) => setTimeout(r, SETTLE));
  }

  // 每个关键词一跑完就落盘：浏览器中途挂掉不丢已采的数据
  if (kwNew > 0) {
    const rows = Array.from(fresh.values()).filter((r) => !written.has(r.status));
    if (rows.length) {
      fs.appendFileSync(INDEX, rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
      rows.forEach((r) => written.add(r.status));
    }
  }
  console.log(`[${kw}] 本轮新增 ${kwNew} · 累计新增 ${fresh.size} · 已落盘 ${written.size}`);
}

console.log("SAVED", INDEX, "新采", written.size, "总计", seen.size + written.size);
