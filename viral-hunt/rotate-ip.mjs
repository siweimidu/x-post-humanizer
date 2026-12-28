// viral-hunt / rotate-ip.mjs
// 用途：采集被限流或大面积超时时，切一个 Clash 节点换出口 IP，然后重跑 enrich
// 跑法：node "<技能目录>/viral-hunt/rotate-ip.mjs" [--group PROXY] [--list]
//
// 说明：本机 Clash Verge 的控制口在 127.0.0.1:9097，secret 读 clash-verge.yaml。
// x-agent-reader 自带 14,000+ 代理池（auto 模式会自动轮换），
// 通常第一次跑不会失败；只有当整片 429/超时出现时，才需要动 Clash 层。

import { readFileSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const argv = process.argv.slice(2);
const argOf = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : d;
};
const LIST_ONLY = argv.includes("--list");
const GROUP = argOf("--group", null);

const CTL = argOf("--controller", "http://127.0.0.1:9097");

function findSecret() {
  if (process.env.CLASH_SECRET) return process.env.CLASH_SECRET;
  const candidates = [
    join(process.env.APPDATA || join(homedir(), "AppData/Roaming"), "io.github.clash-verge-rev.clash-verge-rev", "clash-verge.yaml"),
    join(process.env.APPDATA || join(homedir(), "AppData/Roaming"), "io.github.clash-verge-rev.clash-verge-rev", "config.yaml"),
  ];
  for (const p of candidates) {
    if (!existsSync(p)) continue;
    const m = readFileSync(p, "utf8").match(/^secret:\s*(.+)$/m);
    if (m) return m[1].trim().replace(/^['"]|['"]$/g, "");
  }
  return "";
}

const secret = findSecret();
const headers = { Authorization: `Bearer ${secret}` };

async function api(pathname, init = {}) {
  const r = await fetch(CTL + pathname, { ...init, headers: { ...headers, ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`${pathname} -> HTTP ${r.status}`);
  const txt = await r.text();
  return txt ? JSON.parse(txt) : {};
}

const all = await api("/proxies");
const groups = Object.entries(all.proxies || {})
  .filter(([, v]) => v.type === "Selector")
  .map(([name, v]) => ({ name, now: v.now, all: v.all || [] }));

if (!groups.length) {
  console.error("没找到 Selector 策略组，检查 Clash 是否在运行、控制口是否正确");
  process.exit(2);
}

if (LIST_ONLY || !GROUP) {
  console.log(`控制口 ${CTL} · 策略组 ${groups.length}\n`);
  for (const g of groups) {
    console.log(`[${g.name}] 当前 ${g.now} · 候选 ${g.all.length}`);
    g.all.forEach((n, i) => console.log(`   ${i + 1}. ${n}${n === g.now ? "  ← 在用" : ""}`));
    console.log("");
  }
  if (!GROUP) {
    console.log("切节点：node rotate-ip.mjs --group PROXY");
    process.exit(0);
  }
}

const target = groups.find((g) => g.name === GROUP);
if (!target) {
  console.error(`没有组 ${GROUP}，可用：${groups.map((g) => g.name).join(", ")}`);
  process.exit(2);
}
if (target.all.length < 2) {
  console.error(`[${GROUP}] 只有 ${target.all.length} 个候选，没得换`);
  process.exit(2);
}

const i = target.all.indexOf(target.now);
const next = target.all[(i + 1) % target.all.length];
await api(`/proxies/${encodeURIComponent(GROUP)}`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ name: next }),
});

// 等服务重载后确认出口 IP 变了
await new Promise((r) => setTimeout(r, 1500));
let ip = "未知";
try {
  const r = await fetch("https://api.ipify.org?format=json", { headers: { "User-Agent": "curl/8" } });
  if (r.ok) ip = (await r.json()).ip;
} catch {}

console.log(`[${GROUP}] ${target.now} -> ${next} · 出口 IP ${ip}`);
