# viral-hunt · 素人爆款采集与蒸馏

这套脚本干一件事：**找出「粉丝很少但单帖爆了」的帖子，并把它们变成可复用的写作规律。**

和 `scripts/x-lint.mjs` 的分工：lint 管「像不像人写的」，这里管「为什么会爆」。前者是下限，后者是上限。

---

## 为什么不能只用 API

2026-12 实测：fxtwitter 的搜索、时间线、主页接口全部下线（搜索返 503、`/2/profile/{handle}/statuses` 返 404），只有**单帖接口** `/2/status/{id}` 还活着，而它一次就能给出全文、点赞、转推、回复、**收藏**、浏览量、媒体类型和作者粉丝数。

所以管线是两段：

```
搜索页（必须走浏览器，靠登录态）
      ↓  只拿 status 链接和基础互动数
单帖接口（x-agent-reader，免 key）
      ↓  补全全文 + 收藏数 + 作者粉丝数
倍数打分 → 蒸馏统计
```

---

## 五个脚本

| 脚本 | 干什么 | 跑法 |
|---|---|---|
| `harvest.mjs` | 打开 X 搜索页，多关键词 × 多屏滚动，采帖子索引 | `ego-browser nodejs -e "await import('file:///<技能目录>/viral-hunt/harvest.mjs')"` |
| `enrich.mjs` | 对高赞帖逐条调单帖接口，补全全文与作者数据 | `node "<技能目录>/viral-hunt/enrich.mjs" --min-likes 1000 --limit 60` |
| `score.mjs` | 算爆款倍数，判定素人 / 强爆款 / 常规 | `node "<技能目录>/viral-hunt/score.mjs"` |
| `distill.mjs` | 统计钩子、结构、收藏率、媒体比例，输出对比表 | `node "<技能目录>/viral-hunt/distill.mjs"` |
| `rotate-ip.mjs` | 限流时切 Clash 节点换出口 IP | `node "<技能目录>/viral-hunt/rotate-ip.mjs" --group ANTIGRAVITY` |

`harvest.mjs` 里的 `KEYWORDS` 就是搜索词表，建议用**钩子词**而不是领域词：`千万别`、`整理了`、`我是怎么`、`一个晚上`、`免费`，因为爆款钩子本身在语料里有聚集性。

---

## 数据文件

都在 `data/`，一行一个 JSON，可断点续采：

| 文件 | 内容 |
|---|---|
| `index.jsonl` | harvest 采集的索引（status URL + 基础互动数），去重后累积 |
| `samples.jsonl` | enrich 补全后的样本（全文 + 收藏 + 作者粉丝/注册/帖子数） |
| `scored.jsonl` | 打完分的全量样本 |
| `candidates.jsonl` | 判定为素人爆款的候选（蒸馏主料） |

重跑不会重复：`harvest` 按 status URL 去重，`enrich` 只处理 `samples.jsonl` 里没有的。

---

## 判据

```
爆款倍数 = 单帖点赞 / 作者粉丝数
素人爆款 = 倍数 ≥ 20  且  粉丝 ≤ 3000
```

注册时长只做标注（`素人·新号` / `素人·老号破圈`），**不当门槛**。理由：一个号注册四年、发过七千条还只有 172 粉，说明平台从没给过他量，他就是素人——这正是最值得研究的样本（@summerdoes_，168.8×）。

大 V 的高赞帖倍数通常 < 1，一律剔除：那是账号资产，不是内容本事，学了也没用。

---

## 限流与换 IP

两层防护：

1. **x-agent-reader 自带代理池**（14,000+ 免费代理，auto 模式自动轮换）。实测连续 100 次单帖请求 0 失败，多数情况够用
2. **Clash 层换节点**。真的整片 429/超时了，先看有哪些：

```powershell
node "<技能目录>/viral-hunt/rotate-ip.mjs" --list
node "<技能目录>/viral-hunt/rotate-ip.mjs" --group ANTIGRAVITY
```

控制口 `127.0.0.1:9097`，secret 从 `clash-verge.yaml` 自动读（也可用环境变量 `CLASH_SECRET` 覆盖）。

---

## 样本台账

| 日期 | 索引 | 样本 | 素人爆款 | 备注 |
|---|---|---|---|---|
| 2026-12-28 | 599 | 见 `data/scored.jsonl` | 见 `data/candidates.jsonl` | 8 组钩子词首次采集 |

蒸馏结论写在 `references/viral-playbook.md`，每次扩采后重跑 `distill.mjs` 并更新那份文件，别让结论和样本脱节。
