import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const F = join(SKILL, "data", "candidates.jsonl");
if (!existsSync(F)) { console.log("还没有 candidates.jsonl"); process.exit(0); }
const rows = readFileSync(F, "utf8").replace(/^\uFEFF/, "").split("\n").filter(Boolean).map((l) => JSON.parse(l));
rows.sort((a, b) => b.ratio - a.ratio);
console.log(`素人爆款 ${rows.length} 条\n`);
rows.forEach((r, i) => {
  const t = (r.text || "").replace(/\n/g, " ").slice(0, 44);
  console.log(
    `${String(i + 1).padStart(2)}. ${String(r.ratio).padStart(6)}x ${String(r.likes).padStart(7)}赞 ` +
    `藏${String(r.bookmark_rate).padEnd(4)} ${String(r.followers).padStart(4)}粉 @${r.handle}  ${t}`
  );
});
