#!/usr/bin/env node
// x-lint.mjs — X 推文 · 版式硬校验 + 模板味扫描（零依赖，Node 18+）
//
// 用法:
//   node x-lint.mjs post.txt                 清单推文：条目结构 + 标点 + 模板味
//   node x-lint.mjs post.txt --prose         单条观点推：跳过三行结构与句号检查
//   node x-lint.mjs post.txt --split         输出 thread 建议切点（按分类分组）
//   node x-lint.mjs post.txt --max-weight 280 --max-chars 25000
//   node x-lint.mjs post.txt --json
//
// 退出码: 0 = 无 error, 1 = 有 error, 2 = 用法错误
//
// 报出来的编号就是 references/layout-spec.md 的 L 号，另有 W（模板味）与 X（平台限制）。
// 只校验数得出来的东西；像不像人、比喻贴不贴切，交给人工。

import { readFileSync } from 'node:fs';

const argv = process.argv.slice(2);
let asJson = false, prose = false, wantSplit = false;
let threadMode = false;
let maxWeight = 280, maxChars = 25000, file = null;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--json') { asJson = true; continue; }
  if (a === '--prose') { prose = true; continue; }
  if (a === '--split') { wantSplit = true; continue; }
  if (a === '--thread') { threadMode = true; continue; }
  if (a === '--max-weight' || a === '--max') { maxWeight = Number(argv[++i]); continue; }
  if (a === '--max-chars') { maxChars = Number(argv[++i]); continue; }
  if (!file && !a.startsWith('--')) file = a;
}
if (!file || !Number.isFinite(maxWeight) || !Number.isFinite(maxChars)) {
  console.error('usage: node x-lint.mjs <post.txt> [--prose] [--split] [--json] [--max-weight 280] [--max-chars 25000]');
  process.exit(2);
}

const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const lines = raw.split('\n');
const findings = [];
const add = (level, rule, line, msg, fix) => findings.push({ level, rule, line, msg, fix });

// ── 序号词法 ───────────────────────────────────────────────
const KEYCAP_RE = /^[0-9]\uFE0F?\u20E3|^🔟|^１️⃣/u;
const CIRCLED_RE = /^[\u2460-\u2473\u2776-\u277F\u24EB-\u24F4]/u;
// 2.5 折 不是序号：点后面紧跟数字就不算
const PLAIN_RE = /^(?:\d+[.、)）](?!\d)|（\d+）|\(\d+\))/u;
const INDEX_PREFIX_RE = new RegExp(
  '^\\s*(?:[0-9]\\uFE0F?\\u20E3|🔟|１️⃣|' +
  '[\\u2460-\\u2473\\u2776-\\u277F\\u24EB-\\u24F4]|' +
  '\\d+[.、)）](?!\\d)|（\\d+）|\\(\\d+\\))\\s*', 'u'
);

const stripThreadMark = (s) => s.replace(/^\s*\d+\s*\/\s*\d+\s*/u, '');
const isThreadMarkOnly = (s) => /^\s*\d+\s*\/\s*\d+\s*$/u.test(s);
const isIndexLine = (s) => {
  const t = stripThreadMark(s);
  return KEYCAP_RE.test(t) || CIRCLED_RE.test(t) || PLAIN_RE.test(t);
};
const indexFamily = (s) => {
  const t = stripThreadMark(s);
  return KEYCAP_RE.test(t) ? 'keycap' : CIRCLED_RE.test(t) ? 'circled' : 'plain';
};
const stripIndexPrefix = (s) => stripThreadMark(s).replace(INDEX_PREFIX_RE, '');

const URL_RE = /https?:\/\/[^\s，,）)]+/gu;
const stripUrls = (s) => s.replace(URL_RE, '\u0000');
const stripNoise = (s) =>
  s.replace(/\d+\.\d+/g, '\u0000').replace(/(?:[A-Za-z0-9-]{2,}\.)+[A-Za-z]{2,}/g, '\u0000');
const stripKaomoji = (s) => s.replace(/[（(][^）)]{0,12}[）)]/gu, (m) => (/[｡･ω◕ᴗㅂ]/u.test(m) ? '\u0000' : m));

const isBlank = (s) => s.trim() === '';
const isLinkLine = (s) => /^\s*🔗/u.test(s);

const EMOJI_SET = '\\u{1F300}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{2190}-\\u{21FF}';
const CAT_EMOJI_RE = new RegExp(`^\\s*[${EMOJI_SET}]`, 'u');
const LEAD_EMOJI_RE = new RegExp(`^[${EMOJI_SET}]`, 'u');
const ANY_EMOJI_RE = new RegExp(`[${EMOJI_SET}]`, 'u');

// 分类标题只认两种：emoji 后面跟编号、或纯中文数字编号
function isCatHead(s) {
  if (isLinkLine(s) || isIndexLine(s) || isThreadMarkOnly(s)) return false;
  if (!CAT_EMOJI_RE.test(s)) return /^\s*[一二三四五六七八九十]+、/.test(s);
  const rest = s.replace(CAT_EMOJI_RE, '').trim();
  return /^[0-9一二三四五六七八九十]+\s*[、.]/u.test(rest);
}

// ── 1 标点（先剥序号、剥 URL、剥域名和小数、剥颜文字）──────────
lines.forEach((line, i) => {
  const n = i + 1;
  if (isBlank(line) || isLinkLine(line) || isThreadMarkOnly(line)) return;

  const bare = stripNoise(stripUrls(stripKaomoji(stripIndexPrefix(line))));

  if (!prose && /[。｡]/.test(bare)) add('error', 'L7', n, '出现句号', '改成逗号，或直接断开成两句');
  if (/[．.]/.test(bare)) add('error', 'L8', n, '出现英文句点', '中文推文里去掉它（小数点与域名已豁免）');
  if (/[！!？?]/.test(bare)) add('error', 'L11', n, '出现感叹号或问号', '改成陈述句，劲靠内容本身');
  if (/[；;]/.test(bare)) add('error', 'L11', n, '出现分号', '拆成两句，或换成逗号');
  if (/[：:]/.test(bare) && !isCatHead(line)) add('warn', 'L12', n, '正文出现冒号', '冒号只留给分类标题，正文改成逗号或断开');

  const tail = stripNoise(stripUrls(stripKaomoji(stripIndexPrefix(line.replace(/\s+$/u, '')))));
  // 单条推文里行尾省略号是留白手法，不算违规
  const tailRe = prose ? /[，,、]$/u : /[，,、…]$/u;
  if (tailRe.test(tail)) add('error', 'L10', n, '行尾有标点', '句末不加任何标点，删掉行尾符号');
});

// ── 2 链接行（L15 / L13）────────────────────────────────────
const LINK_OK = /^https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+$/u;
const allUrls = [];
lines.forEach((line, i) => {
  if (!isLinkLine(line)) {
    if (!prose && /https?:\/\//u.test(line)) {
      add('warn', 'L15', i + 1, '网址没在 🔗 行里', '单独起一行写成 🔗 https://…');
    }
    return;
  }
  const url = line.replace(/^\s*🔗\s*/u, '').trim();
  if (!url) { add('error', 'L15', i + 1, '🔗 后面没有网址', '补上完整网址'); return; }
  if (!/^https?:\/\//u.test(url)) {
    add('error', 'L15', i + 1, `链接缺协议: ${url}`, '写成 🔗 https://… ，链接后不加文字');
  } else if (!LINK_OK.test(url)) {
    add('error', 'L13', i + 1, `网址尾部混进了标点: ${url}`, '去掉网址后面的中文标点或空格');
  }
  allUrls.push({ line: i + 1, url });
});

// 网址重复（SKILL Step 1 去重）
const normUrl = (u) => u.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
const urlSeen = new Map();
for (const { line, url } of allUrls) {
  const k = normUrl(url);
  if (urlSeen.has(k)) add('warn', 'L3', line, `网址和第 ${urlSeen.get(k)} 行重复`, '同一站只留一条，镜像写进介绍就行');
  else urlSeen.set(k, line);
}

// ── 3 条目块 ───────────────────────────────────────────────
const blocks = [];
if (!prose) {
  lines.forEach((line, i) => {
    if (!isIndexLine(line)) return;
    const n = i + 1;
    const body = [];
    let sawBlank = false;
    for (let j = i + 1; j < lines.length; j++) {
      if (isBlank(lines[j])) { if (body.length) sawBlank = true; continue; }
      if (isIndexLine(lines[j]) || isCatHead(lines[j])) break;
      if (sawBlank) {
        const isLink = isLinkLine(lines[j]);
        const haveLink = body.some((b) => isLinkLine(b.text));
        const haveIntro = body.some((b) => !isLinkLine(b.text));
        if (!((isLink && !haveLink) || (!isLink && haveLink && !haveIntro))) break;
      }
      body.push({ idx: j, text: lines[j] });
      if (body.length >= 3) break;
    }
    const link = body.find((b) => isLinkLine(b.text));
    const intro = body.find((b) => !isLinkLine(b.text));

    if (body.length > 2) add('error', 'L1', n, `这一条占了 ${body.length + 1} 行，超过三行`, '挤回介绍行，或拆成两条');

    const firstAfter = (() => {
      for (let j = i + 1; j < lines.length; j++) if (!isBlank(lines[j])) return lines[j];
      return '';
    })();
    if (firstAfter && !isLinkLine(firstAfter)) {
      add('error', 'L1', n, '序号行下一行不是 🔗 链接行', '第二行固定为 🔗 + 网址');
    } else if (!link) add('error', 'L15', n, '这一条缺 🔗 链接行', '补第二行');
    if (!intro) add('error', 'L1', n, '这一条缺功能介绍行', '补第三行，写清资源与用途');

    const tail = intro ? intro.idx : link ? link.idx : i;
    let gapInside = 0;
    for (let j = i + 1; j <= tail; j++) if (isBlank(lines[j])) gapInside++;
    if (gapInside > 0) add('error', 'L2', n, `这一条的几行之间夹了 ${gapInside} 个空行`, '三行贴在一起，不空行');

    blocks.push({
      line: n, name: line.trim(), family: indexFamily(line),
      url: link ? link.text.replace(/^\s*🔗\s*/u, '').trim() : '',
      intro: intro ? intro.text.trim() : '',
      start: i, end: tail, raw: lines.slice(i, tail + 1),
    });
  });

  if (!blocks.length) {
    add('error', 'L1', 0, '没有识别到任何序号行',
      '清单推文每站以 1️⃣ / ① / 1. 开头；如果这是单条观点推，加 --prose 重跑');
  }
}

// ── 4 段间留白（L3 / L5）────────────────────────────────────
// 任意两段非空内容之间恰好一个空行；条目内部三行算一段
const segs = [];
{
  let cur = null;
  lines.forEach((l, i) => {
    if (isBlank(l)) { if (cur) { segs.push(cur); cur = null; } return; }
    if (!cur) cur = { start: i, end: i }; else cur.end = i;
  });
  if (cur) segs.push(cur);
}
const insideBlock = new Set();
for (const b of blocks) for (let j = b.start + 1; j <= b.end; j++) insideBlock.add(j);

for (let k = 0; k < segs.length - 1; k++) {
  if (insideBlock.has(segs[k + 1].start)) continue; // 条目内部空行已由 L2 报
  const gap = segs[k + 1].start - segs[k].end - 1;
  const nextLine = lines[segs[k + 1].start];
  const prevLine = lines[segs[k].end];
  const aroundCat = isCatHead(nextLine) || isCatHead(prevLine);
  if (gap !== 1) {
    add(gap < 1 ? 'error' : 'warn', 'L3', segs[k + 1].start + 1,
      `${aroundCat ? '分类标题旁' : '两段之间'}有 ${gap} 个空行，应为 1 个`,
      aroundCat ? '分类标题前后各留一行（L5）' : '条目之间空一行');
  }
}

// ── 5 分类数量与每类条数（L24 / L25）────────────────────────
if (!prose && blocks.length && !threadMode) {
  const catIdx = [];
  lines.forEach((l, i) => { if (isCatHead(l) && !isIndexLine(l)) catIdx.push(i); });
  const catCount = catIdx.length;

  if (blocks.length >= 6) {
    if (catCount && (catCount < 3 || catCount > 5)) {
      add('warn', 'L24', 0, `分了 ${catCount} 类，三到五类最稳`, '超过五类就合并同类（用户指定分类则忽略本条）');
    }
    if (catCount) {
      const per = new Array(catCount).fill(0);
      blocks.forEach((b) => {
        let k = -1;
        for (let c = 0; c < catCount; c++) if (b.start > catIdx[c]) k = c;
        if (k >= 0) per[k]++;
      });
      per.forEach((c, k) => {
        if (c === 1) add('warn', 'L25', catIdx[k] + 1, `第 ${k + 1} 类只有 1 条`, '并进相邻类，或补一条（用户指定分类则忽略）');
      });
    }
  } else if (catCount) {
    add('warn', 'L24', catIdx[0] + 1, `只有 ${blocks.length} 条却分了 ${catCount} 类`, '条目不足六条只写单段（用户指定分类则忽略）');
  }

}

// ── 5b 序号体例（L6）：thread 分片同样适用 ─────────────────────
if (!prose && blocks.length) {
  const fams = new Set(blocks.map((b) => (b.family === 'plain' ? 'plain' : 'symbol')));
  if (fams.size > 1) {
    add('warn', 'L6', 0, '序号体例混用（符号序号 vs 纯数字）',
      '全篇统一：1️⃣–9️⃣ 用 keycap，第 10 条起用 🔟 再转 ⑪⑫，别一半 emoji 一半 1.');
  }
}

// ── 6 emoji 与颜文字（L18 / L19 / L31 / L32 / L33）──────────
// 规则：必须有，但要贴着情绪；装饰性、撒彩虹、零 emoji 都算病
const EMOJI_RE = /\p{Extended_Pictographic}/gu;
const KAOMOJI_RE = /[（(][^）)]{0,14}[ω∀◕ᴗ･ﾟ´`][^）)]{0,14}[）)]|[（(][^）)]{0,14}[）)][^\s，,]{0,4}[✧♡]/u;

// 情绪 emoji：排除功能 🔗、结构标题 emoji、序号 keycap
const moodEmoji = [];
lines.forEach((line, i) => {
  if (isBlank(line) || isLinkLine(line) || isThreadMarkOnly(line)) return;
  let t = line;
  if (isCatHead(line)) t = t.replace(CAT_EMOJI_RE, '');
  t = stripIndexPrefix(t);
  for (const m of t.matchAll(EMOJI_RE)) {
    if (m[0] === '🔗') continue;
    moodEmoji.push({ line: i + 1, ch: m[0] });
  }
});

const kaomojiCount = (raw.match(new RegExp(KAOMOJI_RE.source, 'gu')) || []).length;
const moodTotal = moodEmoji.length;
const moodKinds = new Set(moodEmoji.map((e) => e.ch)).size;

if (moodTotal === 0 && kaomojiCount === 0) {
  add('warn', 'L31', 0, '全篇一个 emoji 和颜文字都没有', '读起来像通稿，情绪落点上至少放一处，结尾求互动那句最合适');
}
if (moodTotal > 6 || (moodKinds > 5 && moodTotal > 4)) {
  add('warn', 'L19', 0, `情绪 emoji ${moodTotal} 个 / ${moodKinds} 种，撒得有点散`,
    '全篇 2–4 处最稳，只放在真有情绪的那几句上');
}

// 同一行连续同款 emoji 超过三个
lines.forEach((line, i) => {
  const run = line.match(/(\p{Extended_Pictographic})\1{3,}/u);
  if (run) {
    const n = [...run[0]].length; // 按码点算，surrogate pair 不能算两个
    add('warn', 'L32', i + 1, `连续 ${n} 个同款 emoji`, '连三个是情绪强度，四个起像凑数');
  }
});

// 行首装饰 emoji（不是分类标题、不是链接行、不是序号）
let leadEmojiLines = 0;
lines.forEach((line, i) => {
  if (isBlank(line) || isLinkLine(line) || isIndexLine(line) || isCatHead(line) || isThreadMarkOnly(line)) return;
  if (LEAD_EMOJI_RE.test(line.trim())) {
    leadEmojiLines++;
    if (leadEmojiLines > 2) {
      add('warn', 'L18', i + 1, '又一行拿 emoji 开头', '段首挂 emoji 是 AI 的招牌动作，情绪 emoji 放句中');
    }
  }
});

// 营销腔组合
const HYPE = /重磅|干货|必看|神器|天花板|绝了|安排上|封神|炸裂|速存/u;
lines.forEach((line, i) => {
  if (HYPE.test(line) && EMOJI_RE.test(line)) {
    add('warn', 'L33', i + 1, '营销词和 emoji 挤在一句', '「🔥重磅」「💎干货」是模板腔，删词或删 emoji');
  }
});

// ── 7 模板味 ───────────────────────────────────────────────
const introLines = blocks.length
  ? blocks.map((b) => ({ line: b.line, text: b.intro }))
  : lines.map((t, i) => ({ line: i + 1, text: t.trim() })).filter((it) => {
      const t = it.text;
      return t && !isLinkLine(t) && !isCatHead(t) && !isThreadMarkOnly(t);
    });

const stemCount = new Map();
for (const it of introLines) {
  const stem = (it.text.match(/^[^\s，,、。]{2}/u) || [''])[0];
  if (stem) stemCount.set(stem, (stemCount.get(stem) || 0) + 1);
}
for (const [stem, c] of stemCount) {
  if (c >= 3) add('warn', 'W1', 0, `${c} 条介绍都以「${stem}」开头`, '相邻句共用骨架，换掉其中几条的开头');
}

const VAGUE_FIT = /适合.{0,4}(查找|学习|研究|阅读|使用|各类|各种|用途|人群|需求)/u;
const vagueFit = introLines.filter((it) => VAGUE_FIT.test(it.text));
if (vagueFit.length >= 2) {
  add('warn', 'W2', vagueFit[0].line, `${vagueFit.length} 条用了「适合 + 空泛用途」`, '换成具体动作或对象，「适合找教材」这种具体用途保留');
}

const VAGUE = ['各类', '各种', '相关资源', '相关服务', '等相关', '丰富的', '海量', '大量资源',
  '一站式', '宝藏', '神器', '干货', '不容错过', '全网最', '天花板'];
for (const it of introLines) {
  const hit = VAGUE.filter((w) => it.text.includes(w));
  if (hit.length) add('warn', 'W2', it.line, `空泛词: ${hit.join('、')}`, '换成具体资源形态、语种、格式或获取门槛');
}

// 「值得收藏」这类评价收尾允许一次，第二次起才报
const ECHO = ['值得收藏', '强烈推荐', '建议收藏', '必收', '人手一个'];
const echoHits = introLines.filter((it) => ECHO.some((w) => it.text.includes(w)));
if (echoHits.length > 1) {
  add('warn', 'W6', echoHits[1].line, `「值得收藏」类评价出现 ${echoHits.length} 次`, '全篇最多留一次，放在结尾');
}

// 数量、排名、与具名站点比高下；「理科比文科全」「第一个想到它」不算
const CLAIM = /(\d[\d,.]*\s*(?:万|亿|[wW])\s*(?:本|篇|册|条|个|种|部))|(?:全球|世界|全网|国内|全网)\s*(?:最大|最全)|(?:最大|最全|最丰富|历史最久)的|第一(?:大|名|梯队)|比.{1,12}(?:站|网|库|平台|Gutenberg|LibGen|Z-Library|arXiv)/u;
for (const it of introLines) {
  if (CLAIM.test(it.text)) add('warn', 'W3', it.line, '出现数量、排名或对比断言', '素材里没有出处就删，别替网站编数字');
}

const FAKE = ['长期在用', '亲测', '一直在用', '用了好几年', '老用户', '私藏', '老粉'];
for (const it of introLines) {
  const hit = FAKE.filter((w) => it.text.includes(w));
  if (hit.length) add('warn', 'W4', it.line, `疑似编造经历: ${hit.join('、')}`, '素材里没写就别替用户吹，改成可复现的界面观察');
}

const dashCount = (raw.match(/——|—/gu) || []).length;
if (dashCount > 3) add('warn', 'W5', 0, `破折号 ${dashCount} 处`, '超过三处挑最没用的删');

// 介绍过长：逗号分句 > 4，或单行权重 > 80
for (const it of introLines) {
  // 整行被引号包住的是引用原文（比如要丢给 AI 的安装指令），一个字都不该动
  if (/^\s*[「"“][\s\S]*[」"”]\s*$/u.test(it.text)) continue;
  const clauses = it.text.split(/[，,]/u).filter((s) => s.trim()).length;
  const w = weightOf(it.text);
  if (clauses > 4) add('warn', 'L20', it.line, `介绍 ${clauses} 个逗号分句`, '压到一到两句、最多四个分句');
  else if (w > 150) add('warn', 'L20', it.line, `这一行权重 ${w}，太长了`, '拆成两句，或删掉不影响判断的修饰');
}

// Markdown（L23）
lines.forEach((line, i) => {
  if (isBlank(line) || isLinkLine(line)) return;
  if (/^\s*(?:#{1,6}\s|[-*+]\s|>\s)/u.test(line) || /\*\*|__|`/u.test(line)) {
    add('warn', 'L23', i + 1, '出现 Markdown 标记', '发布框不渲染，去掉 # ** ` > 这类符号');
  }
});

// ── 8 权重与字符数 ─────────────────────────────────────────
function weightOf(text) {
  let w = 0;
  const urls = text.match(URL_RE) || [];
  w += urls.length * 23;
  let rest = text.replace(URL_RE, '').replace(/[0-9]\uFE0F?\u20E3|🔟/gu, '\u0000');
  for (const ch of rest) {
    const cp = ch.codePointAt(0);
    if (cp === 0x0a) continue;
    if (cp === 0x0000) { w += 2; continue; }
    if ((cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) ||
        (cp >= 0x3040 && cp <= 0x30ff) || (cp >= 0xac00 && cp <= 0xd7af) ||
        (cp >= 0x3000 && cp <= 0x303f) || (cp >= 0xff00 && cp <= 0xffef) ||
        cp >= 0x1f000) w += 2;
    else w += 1;
  }
  return w;
}

const weight = weightOf(raw);
const chars = [...raw].length;
const cjkChars = (raw.match(/[\u4e00-\u9fff]/gu) || []).length;
const catHeads = lines.filter((l) => isCatHead(l) && !isIndexLine(l)).length;

if (weight > maxWeight && !threadMode) {
  add('info', 'X1', 0, `权重 ${weight} 超出单条上限 ${maxWeight}`,
    '按 --split 的建议切 thread，或确认是 X Premium 后用 --max-weight 25000');
}
if (chars > maxChars) add('error', 'X2', 0, `字符数 ${chars} 超出上限 ${maxChars}`, '长文上限 25000 字符');

// ── 9 thread 切点：以分类为单位，单类超限才在条目间切 ──────────
const splits = [];
if ((wantSplit || weight > maxWeight) && blocks.length) {
  const catIdx = [];
  lines.forEach((l, i) => { if (isCatHead(l) && !isIndexLine(l)) catIdx.push(i); });

  // 每条归到它上头最近的分类标题；没有分类就全归一组
  const groups = [];
  for (const b of blocks) {
    let k = -1;
    for (let c = 0; c < catIdx.length; c++) if (b.start > catIdx[c]) k = c;
    const key = k;
    let g = groups.find((x) => x.key === key);
    if (!g) { g = { key, head: key >= 0 ? catIdx[key] : -1, blocks: [] }; groups.push(g); }
    g.blocks.push(b);
  }

  const preamble = [];   // 引子（第一个块之前的非空行，不含分类标题）
  for (let j = 0; j < blocks[0].start; j++) {
    if (!isBlank(lines[j]) && !isCatHead(lines[j])) preamble.push(j);
  }
  const tailLines = [];  // 结尾（最后一个块之后）
  for (let j = blocks[blocks.length - 1].end + 1; j < lines.length; j++) if (!isBlank(lines[j])) tailLines.push(j);

  // 打包单元：分类标题和它下面的第一条绑在一起，其余条目各自成单元
  const units = [];
  for (const g of groups) {
    g.blocks.forEach((b, k) => {
      const idxs = [];
      if (k === 0 && g.head >= 0) idxs.push(g.head);
      for (let j = b.start; j <= b.end; j++) idxs.push(j);
      units.push(idxs);
    });
  }

  const pack = [];
  let cur = { lines: [...preamble], w: preamble.reduce((s, j) => s + weightOf(lines[j]), 0) };
  for (const u of units) {
    const w = u.reduce((s, j) => s + weightOf(lines[j]), 0);
    if (cur.w + w > maxWeight && cur.lines.length) { pack.push(cur); cur = { lines: [], w: 0 }; }
    cur.lines.push(...u);
    cur.w += w;
  }
  cur.lines.push(...tailLines);
  if (cur.lines.length) pack.push(cur);
  pack.forEach((p) => splits.push({ lines: p.lines, weight: p.w }));
}

// ── 10 输出 ────────────────────────────────────────────────
const order = { error: 0, warn: 1, info: 2 };
findings.sort((a, b) => order[a.level] - order[b.level] || a.line - b.line);
const errors = findings.filter((f) => f.level === 'error').length;
const warns = findings.filter((f) => f.level === 'warn').length;

if (asJson) {
  console.log(JSON.stringify({ file, mode: prose ? 'prose' : 'list', entries: blocks.length,
    categories: catHeads, cjkChars, chars, weightedLength: weight, maxWeight, maxChars,
    errors, warns, findings, threadPlan: splits }, null, 2));
} else {
  console.log(`\n📄 ${file}  (${prose ? '单条模式' : '清单模式'})`);
  console.log(`   条目 ${blocks.length} · 分类 ${catHeads} · 汉字 ${cjkChars} · 权重 ${weight}/${maxWeight} · 字符 ${chars} · error ${errors} · warn ${warns}\n`);
  if (!findings.length) console.log('✅ 版式和模板味都没查出问题，语义层再自己过一遍\n');
  for (const f of findings) {
    const icon = f.level === 'error' ? '❌' : f.level === 'warn' ? '⚠️ ' : 'ℹ️ ';
    console.log(`${icon} [${f.rule}${f.line ? ` 第${f.line}行` : ''}] ${f.msg}`);
    if (f.fix) console.log(`      → ${f.fix}`);
  }
  if (splits.length > 1) {
    console.log(`\n🧵 建议切成 ${splits.length} 条 thread：`);
    splits.forEach((s, k) => {
      const from = Math.min(...s.lines) + 1, to = Math.max(...s.lines) + 1;
      console.log(`   ${k + 1}/${splits.length}  第${from}–${to}行  权重 ${s.weight}${s.weight > maxWeight ? '  ⚠️ 仍超限，这一条要在条目之间再切' : ''}`);
    });
  }
  if (warns && !errors) console.log('\nwarn 是提示不是禁令，逐条判断后留或改');
  console.log('');
}

process.exit(errors ? 1 : 0);
