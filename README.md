# X 改写 · x-post-humanizer

把一条 AI 味很重的 X 推文改成真人写的，或者从一堆网站 / 工具 / 书单直接写出一条能发的推文。

两个引擎叠着用：**12 条去 AI 味规则**（来自 520 万字双轮对照语料）+ **一套版式硬规格**（三行条目、禁句号、emoji 分类、留白）。两者会撞的地方写死了 12 行仲裁，不由执行者临场权衡。

配套一个零依赖 Node 脚本，把能数出来的东西全部自动校验：版式、模板味、thread 切点。

---

## 它治什么病

不是凭空设计。先把「网站清单 + 版式规范」交给一个没有这个技能的 agent，它交出来的稿长这样：

| 病 | 实测 |
|---|---|
| 三行之间全塞了空行 | 19 条全中，直接违反版式硬规范 |
| 介绍句骨架同款 | 15 条里 14 条以「适合…」收尾 |
| 编造排名与数量 | `覆盖最全`、`体量最大的入口之一`、`历史最久的` |
| 编造使用经历 | `都是长期在用的公开入口`——比 AI 味更假 |

这四类正好对应脚本的 `L2`、`W1`、`W3`、`W4`。改前改后逐处对照在 `examples/before-after.md`。

---

## 安装

解压到技能目录即可，Anthropic Agent Skills / DSH / Claude Code 都认这个结构：

```powershell
Expand-Archive "x-post-humanizer-v1.0.0.zip" -DestinationPath "$HOME\.dsh\skills" -Force
```

压缩包有两种名字，内容完全一样：Release 里是 `x-post-humanizer-v1.0.0.zip`（GitHub 不支持非 ASCII 的 asset 名），本地另存的那份叫 `X 改写.zip`。解压出来的顶层目录都是 `x-post-humanizer/`。

装好后技能名是 `x-post-humanizer`，描述里带 `改写推文`、`去 AI 味`、`这推文太 AI 了`、`资源合集排版` 这类触发词，说一句就自动匹配。

---

## 用

```powershell
# 清单推文（三行条目）
node scripts/x-lint.mjs post.txt

# 单条观点推：跳过三行结构和句号检查
node scripts/x-lint.mjs post.txt --prose

# 超过 280 权重时给 thread 切点
node scripts/x-lint.mjs post.txt --split

# 校验拆好的某个分片（跳过分类数量提醒）
node scripts/x-lint.mjs thread-1of7.txt --thread

# X Premium 长文口径
node scripts/x-lint.mjs post.txt --max-weight 25000 --max-chars 25000
```

退出码 `0` = 无 error，`1` = 有 error。报出来的编号直接对应规格：

```
❌ [L2 第7行] 这一条的几行之间夹了 2 个空行
      → 序号、链接、介绍三行贴在一起
⚠️  [W3 第13行] 出现数量、排名或对比断言
      → 素材里没有出处就删，别替网站编数字
```

`L` 开头翻 `references/layout-spec.md`，`W`/`X` 开头查 `SKILL.md` 第 8 节的编号对照表。

---

## 里面有什么

```
x-post-humanizer/
├── SKILL.md                      五步工作流、六病清单、仲裁表、编号对照
├── references/
│   ├── human-tone-rules.md       12 条规则全文 + 实测数据 + X 级永不改清单
│   ├── layout-spec.md            L1–L30 版式硬规格
│   ├── viral-playbook.md         素人爆款剖析：判据、结构、样本台账
│   ├── viral-mechanics.md        502 条实测：13 条机制、双指标陷阱
│   ├── viral-templates.md        十一型模板库，每型带真实样本与骨架
│   └── viral-methods-20.md       外部 20 条写作技巧 × 实测对照
├── examples/
│   ├── before-after.md           真实基线稿与改后对照，逐处标规则
│   └── sample-post.txt           成品样例，error 0 warn 0
├── scripts/
│   └── x-lint.mjs                零依赖校验（版式 + 模板味 + emoji）
├── viral-hunt/                   爆款采集与蒸馏（harvest/enrich/score/classify…）
├── data/keywords.txt             搜索词表（159 组）
└── LICENSE
```

---

## 四个关键决定

**一、不编造是硬门槛，不是风格建议。** 素材分成 A（用户给的）、B（公认事实）、C（不确定）、D（无信息）四档，每档写法不同。C 档要求真打开看一眼，写界面级观察（跳不跳验证页、要不要注册、什么格式），而不是「以…为主」这种弱断言——弱断言读起来还是像编的。D 档剔掉，除非用户锁定了它的位置。

**二、区分「本机打不开」和「站点挂了」。** 这是实测踩出来的坑：影子图书馆的域名常被 DNS 污染，`curl` 返 `000`。写成「站点打不开」会误伤用户天天在用的站。脚本命令带 `%{remote_ip} %{errormsg}`，报 `schannel: failed to receive handshake` 或解析到无关 IP 的，一律记待核实，不写进稿子。

**三、「像人」不等于加口语。** 人味来自具体信息、取舍和不均匀：写得出只有打开过页面才知道的细节，敢说哪个慢、哪个要注册，条目长度不必对齐。加「说实话」「亲测好用」是塑料人味，比 AI 味更容易被认出来。

**四、emoji 是必需品，但只贴在情绪上。** 全篇零 emoji 读起来像通稿，每段开头挂一个又一眼是 AI。判据是位置不是数量：`🔗` 属于功能、分类标题那个属于结构，剩下的情绪 emoji 全篇只放 2–4 处，落在真有情绪的那一句上。`😭😭😭` 连三个是强度，四个就是凑数；`🔥重磅`、`💎干货` 这种营销组合一律拆掉。脚本查 L31（零表情）、L18（段首挂）、L19（撒太多）、L32（连用过头）、L33（营销组合）。

---

## 验证记录

三轮独立测试，产物都在 `examples/`：

| 测试 | 结果 |
|---|---|
| 官方样例（9 条 4 类） | `error 0 warn 0`，`--split` 切成 5 段，每段 200–230 权重 |
| 基线稿（19 条带空行、编造断言） | 19 个 error 全中，6 个 warn |
| 改写路径（4 条学术站，含编造评价） | `error 0`，一次交成品不中断 |
| 冷启动（12 个站、用户限「别删也别瞎编」） | `error 0`，12 条一条没删，逐条对账表 |

脚本误报单元测试覆盖：`10.` 序号、`2.5` 小数点、颜文字里的 `｡`、散文推文、`❶` 圈码、URL 尾部标点、BOM、CRLF、thread 标记两种写法。

---

## 来源与许可

规则与实测数据参考 [lieflat-less-ai-tone](https://github.com/larashero3-dotcom/lieflat-less-ai-tone)（Copyright © 2026 shiujan，CC BY-NC 4.0）：只保留 12 条规则与语义判据，删去其检测报告流程与脚本，全部改写为推文形态，并新增版式规格、模板味扫描、thread 算法与校验脚本。

本作品同样以 **CC BY-NC 4.0** 发布：署名、非商业。详见 `LICENSE`。
