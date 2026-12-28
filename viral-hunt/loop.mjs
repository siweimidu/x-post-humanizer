// viral-hunt / loop.mjs
// 用途：无人值守循环采集。每轮 = 采一批关键词 → 并发补全 → 打分 → 报告进度
// 跑法：node "<技能目录>/viral-hunt/loop.mjs" [--batches 10] [--kw-per-batch 5] [--enrich 200]
//
// harvest 必须走 ego-browser（单帖接口能读、搜索接口已 503），这里用子进程调它。
// 中断安全：索引、样本、分数都在 data/ 里按行追加，重跑只补没采过的。

import { execSync } from "node:child_process";
import { existsSync, readFileSync, mkdirSync } from "node:fs";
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
const BATCHES = arg("--batches", 10);
const PER = arg("--kw-per-batch", 5);
const ENRICH = arg("--enrich", 200);
const CONC = arg("--concurrency", 6);

const HARVEST = join(SKILL_DIR, "viral-hunt", "harvest.mjs");
const ENRICHJS = join(SKILL_DIR, "viral-hunt", "enrich.mjs");
const SCORE = join(SKILL_DIR, "viral-hunt", "score.mjs");

const count = (f) => {
  const p = join(DATA, f);
  if (!existsSync(p)) return 0;
  return readFileSync(p, "utf8").replace(/^\uFEFF/, "").split("\n").filter(Boolean).length;
};

const kwTotal = (() => {
  const p = join(DATA, "keywords.txt");
  if (!existsSync(p)) return 0;
  return readFileSync(p, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).length;
})();

console.log(`循环采集：${BATCHES} 批 × ${PER} 词（词表共 ${kwTotal}）· 每批补全 ${ENRICH} 条 · 并发 ${CONC}`);
console.log(`起始：index ${count("index.jsonl")} · samples ${count("samples.jsonl")} · 素人 ${count("candidates.jsonl")}\n`);

for (let b = 0; b < BATCHES; b++) {
  const from = (b * PER) % Math.max(kwTotal, 1);
  const to = Math.min(from + PER, kwTotal);
  console.log(`\n===== 第 ${b + 1}/${BATCHES} 批：关键词 ${from}–${to} =====`);

  try {
    execSync(`ego-browser nodejs -e "await import('file:///${HARVEST.replace(/\\/g, "/")}')"`, {
      stdio: "inherit",
      timeout: 3600000,
      windowsHide: true,
      env: { ...process.env, KW_FROM: String(from), KW_TO: String(to) },
      shell: "cmd.exe",
    });
  } catch (e) {
    console.log("harvest 出错，继续下一批：", String(e).slice(0, 120));
  }

  try {
    execSync(`node "${ENRICHJS}" --limit ${ENRICH} --concurrency ${CONC}`, {
      stdio: "inherit",
      timeout: 3600000,
      windowsHide: true,
      shell: "cmd.exe",
    });
  } catch (e) {
    console.log("enrich 出错，继续：", String(e).slice(0, 120));
  }

  try {
    execSync(`node "${SCORE}"`, { stdio: "inherit", timeout: 300000, windowsHide: true, shell: "cmd.exe" });
  } catch {}

  console.log(`\n>>> 进度：index ${count("index.jsonl")} · samples ${count("samples.jsonl")} · 素人 ${count("candidates.jsonl")}/500`);

  if (count("candidates.jsonl") >= 500) {
    console.log("已达标 500 条，停止采集");
    break;
  }
}

console.log("\n循环结束");
