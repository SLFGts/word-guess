# 猜词小程序 - 项目进度（2026-10-12 复核更新）

## 项目状态

**前端高保真还原 ✅ 完成 + 后端绑定 ✅ 完成 + 双模式架构 ✅ 完成 + 4 层提示系统 ✅ 完成 + BGM/音效 ✅ 完成**

当前处于 **B5 体验调校阶段**，基础玩法已跑通，UI 已完成高保真还原，提示系统为 4 层递进（T1 类别 → T2 范围 → T3 特征 → T4 提问裁判）。

> **2026-10-12 复核说明**：数月未接触后重新接管项目，已通读全部代码并跑通本地链路。以下章节为本次复核的**文档校准**与**启动修复记录**，以此份文档 + 代码为准（PLAN.md 的提示系统章节、FONTS.md、BACKEND.md 的部分描述已过时，详见下文差异清单）。

---

## 已完成的工作

### 1. 前端页面高保真还原（轻松像素涂鸦风）

基于 `高保真原型设计/` React 原型进行 UI 还原，建立完整设计 Token 体系：

| 文件 | 内容 | 状态 |
|------|------|------|
| `app.wxss` | 全局样式 + 设计 Token（--color-* / --space-* / --text-* / --radius-* / --shadow-*）+ @font-face 字体 | ✅ |
| `pages/index/` | 首页：品牌 logo + 模式选择卡片 + 最近战绩 + 规则弹窗 | ✅ |
| `pages/game/` | 游戏页：自定义导航栏 + 英雄卡片 + 输入提交 + 猜测历史 + 提示列表 + 底部操作栏 | ✅ |
| `pages/result/` | 结算页：庆祝装饰 + 目标词卡片 + 成绩四宫格 + 分数曲线图(Canvas) + 操作按钮 | ✅ |
| `pages/stats/` | 统计页：数据概览 + 每日挑战 + 成就徽章 + 最近游戏 + 详情弹窗 | ✅ |
| `components/rules-modal/` | 规则说明弹窗（3级提示说明） | ✅ |
| `components/quit-modal/` | 放弃确认弹窗（显示猜测次数+最高分） | ✅ |
| `components/giveup-modal/` | 放弃结算弹窗（显示目标词+成绩） | ✅ |

**UI 规范文档**：
- `UI_RESTORATION_SPEC.md` — UI 还原规范（换算基准/Token/组件/坑位/checklist）
- `DESIGN_TOKEN_CONTRACT.md` — 设计 Token 约定
- `CLAUDE.md` — 项目总览与开发铁律

**设计 Token 体系**（`app.wxss`）：
- 颜色：主色/辅色/语义色/文字色/背景色等 20+ 个变量
- 间距：8rpx 起 8 级阶梯
- 字号：16rpx 起 10 级阶梯
- 圆角：10rpx 起 5 级阶梯
- 阴影：3 级阶梯
- 动效：ease-out-back / ease-out-quint 等缓动函数

### 2. 后端绑定（双模式架构）

| 云函数 | Mode A (vector) | Mode B (embedding) | 状态 |
|--------|-----------------|---------------------|------|
| `newGame` | 下载向量→LLM 选词+预生成3级提示→存数据库 | 选词→调 Embedding API→存目标词向量 | ✅ |
| `guess` | 查排名表→对数映射→返回分数 | 调 Embedding API→1v1 余弦相似度→返回原始相似度 | ✅ |
| `getHint` | 返回3级递进提示（T1类别/T2范围/T3特征） | 同左 | ✅ |
| `getAnswer` | 返回目标词答案 | 同左 | ✅ |

**切换方式**：云开发控制台设置环境变量 `SIMILARITY_MODE`（`vector` 或 `embedding`）

### 3. 提示系统（4 层递进）

T1 类别提示在开局随 newGame 预生成并**直接展示**在字数后；T2/T3 通过按钮依次解锁；T4 为提问裁判：

| 级别 | 内容 | 获取方式 | 示例 |
|------|------|----------|------|
| T1 类别 | 词性+所属大类（≤10字） | 开局预生成，直接展示 | 「一种水果」「一种哺乳动物」 |
| T2 范围 | 产地/体型/颜色/功能等（≤20字） | 按钮1，LLM 实时生成 | 「常见于热带地区」「属于犬科」 |
| T3 特征 | 鲜明具体特征（≤20字） | 按钮2，LLM 实时生成 | 「果皮有刺且气味浓烈」 |
| T4 裁判 | 玩家提问，LLM 引导性回答 | 按钮3，每局 1 次 | 问「它是动物吗」→「是的」 |

设计要点：
- 四条提示形成「类别→范围→特征→交互裁判」的递进漏斗
- LLM 一次调用（smart_pick）选词 + 预生成 T1/T2/T3，玩家点提示命中缓存秒返
- 泄露判定：不含目标词 2 字及以上连续子串（单字重叠放过）
- 每级每局仅可点一次；T4 须先解锁 T1+T2+T3
- 已知边缘 case：smart_pick 失败时 t1 为 null，T4 会被「请先查看全部提示」永久阻塞（待修）

### 4. 代码质量

- ✅ 启用组件按需注入（`lazyCodeLoading: "requiredComponents"`）
- ✅ GitHub 仓库：`https://github.com/SLFGts/word-guess`
- ✅ API Key 安全（`.env` 已排除）
- ✅ 冗余文件归档至 `_legacy/` 目录（原型、调试脚本、skill 缓存等）
- ✅ `.gitignore` 完善（新增 `__pycache__`、`.trae/`、`node_modules` 等）

### 5. 字体加载

- ✅ 最终方案：`app.wxss` 中使用 `@font-face` + jsdelivr CDN HTTPS 链接
- ✅ 字体文件：ZCOOL KuaiLe（圆润中文）+ Press Start 2P（像素英文）
- ⚠️ `ERR_CACHE_MISS` 警告：jsdelivr CDN 缓存策略导致，不影响功能

---

## 待完成的工作

### 立即可做

| 任务 | 说明 | 优先级 |
|------|------|--------|
| **相似度效果实测** | Mode B 下验证余弦相似度分布是否合理 | 🔴 高 |
| **颜色阈值调校** | 根据实测数据调整相似度→颜色的映射 | 🟡 中 |
| **真机全面测试** | 在手机端测试完整流程 | 🔴 高 |

### 后续优化

| 任务 | 说明 | 优先级 |
|------|------|--------|
| **Mode A 冷启动优化** | 向量文件从云存储下载（已实现），但首次仍慢（10-20 秒） | 🟡 中 |
| **分数映射优化** | Mode B 目前是原始相似度，可考虑更友好的展示方式 | 🟢 低 |
| **每日挑战逻辑** | 目前只是占位，需要实现每日固定目标词 | 🟢 低 |
| **分享功能** | P1 阶段再做 | 🟢 低 |

---

## 联调测试清单

### 首页
- [x] 快速开始按钮跳转正常
- [x] 模式选择卡片点击正常
- [x] 规则弹窗显示/关闭正常
- [x] 最近战绩显示正常（首次为空）
- [x] 导航栏标题「词踪」
- [ ] 真机显示效果验证

### 游戏页
- [x] 开局云函数调用成功（Mode A/B 均验证）
- [x] 输入猜词→分数/相似度显示正常
- [x] Mode A: OOV 词提示「词库里没有这个词」
- [x] Mode B: 无词库限制，任意词都可计算
- [x] 猜中→跳转结算页
- [x] 提示按钮点击→3级递进提示正常
- [x] 提问裁判→输入框→回答正常
- [x] 放弃确认弹窗→放弃结算弹窗
- [x] 猜测次数数字橙色高亮
- [x] 提交弹窗文案「计算中」
- [x] 放弃弹窗显示历史最高分（非最近一次）
- [ ] **相似度效果实测**（核心待验证）
- [ ] 真机显示效果验证

### 结算页
- [x] 成绩数据展示正常
- [x] 再来一局→重置游戏
- [x] 返回首页→显示最近战绩
- [x] 导航栏标题「词踪」
- [ ] 真机显示效果验证

### 统计页
- [x] 数据概览显示正常
- [x] 成就徽章 emoji 补全
- [x] 历史列表显示正常
- [x] 游戏详情弹窗正常
- [x] 导航栏标题「词踪」
- [ ] 真机显示效果验证

---

## 技术架构

### 双模式对比

| 指标 | Mode A（vector） | Mode B（embedding） |
|------|-------------------|------------------------|
| 冷启动 | 10-20 秒（下载 41MB） | **0 秒** |
| 每次猜词 | < 100ms | 200-500ms |
| 分数形式 | 排名映射百分比（78.8%） | 原始余弦相似度（0.7234） |
| 词库限制 | 53219 词（OOV 提示） | 无限制（任意词） |
| 月费 | ¥1 | ≈ ¥0 |
| 适用场景 | 正式环境（分数更精准） | 调试/快速验证 |

### 数据流

```
用户输入 → api.guess() → 云函数 guess()
                            ↓
                    读 similarityMode 字段
                            ↓
              ┌─────────────┴─────────────┐
              ↓                           ↓
         Mode A: vector              Mode B: embedding
         查 rankings 表              调 Embedding API
         对数映射→score              1v1 点积→similarity
              ↓                           ↓
              ─────────────┬─────────────┘
                            ↓
                    返回前端显示
```

### 状态管理

- `game-store.js`：单局游戏状态（去重+最高分）
- `wx.setStorageSync`：跨局持久化（历史记录+统计）
- 云数据库 `games` 集合：多局游戏数据（含 `similarityMode` 字段）

---

## 关键决策记录

| 决策 | 日期 | 说明 |
|------|------|------|
| **双模式架构** | 2026-07-10 | 保留 Mode A 向量方案作为正式环境，新增 Mode B Embedding API 方案解决冷启动问题 |
| **字体加载方案** | 2026-07-10 | 放弃 `wx.loadFontFace`（不支持本地路径/CDN 权限问题），改用 wxss `@font-face` + jsdelivr CDN |
| **GitHub 仓库** | 2026-07-10 | `SLFGts/word-guess`，同时用于代码版本管理和字体 CDN |
| **Embedding 模型** | 2026-07-10 | 选择 `text-embedding-v4`（最新版，免费额度 100 万 Token） |
| **相似度展示** | 2026-07-10 | 直接使用原始余弦相似度（多位小数），不做映射 |
| **UI 高保真还原** | 2026-07-13 | 基于 React 原型进行小程序高保真还原，建立完整设计 Token 体系 |
| **提示系统3级递进** | 2026-07-13 | 从2级提示升级为「类别→范围→特征」3级递进漏斗 |
| **冗余文件归档** | 2026-07-14 | 将 prototype/、scripts/_*、.agents/ 等归档至 `_legacy/` |
| **导航栏统一** | 2026-07-14 | 所有页面导航栏标题统一为「词踪」 |

---

## 成本估算

| 资源 | 免费额度 | MVP 用量 | 费用 |
|------|----------|----------|------|
| 云函数调用 | 1000 万次/月 | ~10 万次/月 | 免费 |
| 云数据库 | 2GB 存储 | ~1GB/月 | 免费 |
| LLM 调用（qwen-turbo） | - | ~1000 次/月 | ~¥10/月 |
| Embedding API（v4） | 100 万 Token | ~3000 Token/月 | 免费 |
| 云存储 | 5GB | ~50MB | 免费 |
| GitHub + jsdelivr | 无限 | ~3.2MB 字体 | 免费 |

**MVP 阶段总成本：约 ¥10/月**（仅 LLM 费用）

---

## 下一步

1. **实测相似度效果**：用不同目标词验证 Mode B 的余弦相似度分布
2. **调校颜色阈值**：根据实测数据调整 `< 0.3 / 0.3-0.6 / >= 0.6` 的映射
3. **真机全面测试**：验证完整流程和 UI 效果
4. **决定正式方案**：Mode A（精准但慢）还是 Mode B（快但需调校）

---

**预计完成时间**：P0 MVP 可在 1-2 周内上线（含联调+测试+打磨）

---

## 2026-10-12 环境复核与文档校准

### 1. 本地运行与调试指南（当前有效）

**环境现状（已核实，无需重装）**：
- 微信开发者工具已安装（`/Applications/wechatwebdevtools.app`），直接打开本项目根目录即可（`project.config.json`：miniprogramRoot=`miniprogram/`，AppID `wx7368dce1890844d0`）
- 系统 Python（pyenv 3.13.3）已装全部依赖：gensim / numpy / openai / jieba / pypinyin / python-dotenv
- Node 22 已装；高保真原型 `node_modules` 已就绪；云函数无需本地 node_modules（DevTools 上传时「云端安装依赖」）

**三条本地启动路径**：

| 用途 | 命令 | 地址 |
|------|------|------|
| 本地玩法原型（Python，验证猜词/提示核心链路） | `python3 scripts/serve_local.py` | http://localhost:8000 |
| React 高保真原型（UI 视觉基准，只读） | `cd 高保真原型设计 && npm run dev` | http://localhost:8443 |
| 小程序真机调试 | 微信开发者工具打开本项目 → 编译/预览 | — |

**注意**：本机开着代理（ClashX），命令行访问 localhost 要加 `--noproxy '*'`，否则 connection refused。

**环境变量**：`.env`（本地 Python 服务用，LLM_BASE_URL / LLM_API_KEY / LLM_MODEL=qwen-turbo）；云函数环境变量见 BACKEND.md（在云开发控制台配置，含 SIMILARITY_MODE）。

**数据文件**（都在 `data/`，勿删）：`vectors.json`（106MB，本地原型用）、`vectors-f32.bin` + `vectors-words.json`（云函数 Mode A 用，需上传云存储 `vectors/`）、`vocab-final.json`（词属性）。

### 2. 启动修复记录（本次）

| # | 问题 | 修复 |
|---|------|------|
| 1 | `serve_local.py` 的 `HTML_PATH` 指向 `prototype/index.html`，该目录 2026-07-14 已归档到 `_legacy/`，GET / 一直 404 | 改为优先 `prototype/`、回退 `_legacy/prototype/` |
| 2 | `serve_local.py` 的 `/new_game` 不返回 `t1`，与云函数 newGame 返回结构不一致，原型页拿不到类别提示 | 响应补 `t1` 字段 |
| 3 | `_legacy/prototype/index.html` 提示按钮还是旧三级文案（描述/锚点），与 4 层系统语义不符 | 按钮改「范围/特征」，提示渲染带层级标签，开局展示 t1 |
| 4 | 高保真原型 `npm run dev` 起不来：`vite.config.ts` 引用不存在的 `.figma/make/site.json`（Figma Make 本地配置，从未提交 git） | 补建 `.figma/make/site.json`（title/语言/robots） |

### 3. 文档与代码差异清单（以代码为准，文档待刷新）

| # | 文档说法 | 代码实际 |
|---|----------|----------|
| 1 | FONTS.md / PROGRESS.md：字体走 jsdelivr CDN | 已切阿里云 OSS `fenger-bucket.oss-cn-beijing.aliyuncs.com`（commit ee87afc），app.wxss @font-face + app.js/result.js/game.js wx.loadFontFace 双路加载 |
| 2 | FONTS.md：不用 wx.loadFontFace | 实际在用（OSS 网络地址可加载） |
| 3 | PROGRESS.md：提示系统 3 级递进 | 实际 4 层：T1 类别（开局展示）+ T2 范围 + T3 特征 + T4 提问裁判（game.js / getHint / serve_local 一致） |
| 4 | PLAN.md：T1 描述 / T2 锚点 | 更旧的两级设计，已被上述 4 层取代，PLAN.md 提示章节整体过时 |
| 5 | PROGRESS.md：无 BGM/音效记录 | app.js 已有 BGM 循环 + win/click/hint/fail 音效（OSS 音频），index/game/result 三页有开关 |
| 6 | PROGRESS.md：每日挑战只是占位 | streak 连续天数计算已实现（stats.js `_calcDailyChallenge`），缺的只是「每日固定目标词」（daily 模式仍随机选词） |
| 7 | BACKEND.md：Mode B 用 text-embedding-v4 | 代码默认 `text-embedding-v3`，可用环境变量 `EMBEDDING_MODEL` 覆盖 |
| 8 | BACKEND.md 云函数 key `sk-9255...` 与 `.env` 本地 key 不同 | 两套 key；本地 key 实测免费额度已耗尽（见下） |
| 9 | `miniprogram/assets/fonts/` 有 3.4MB 本地字体 | 无任何代码引用（字体全走 OSS），白占主包体积，建议删除或移出 |
| 10 | newGame/package.json description「预生成T1/T2」、api.js 注释「level1=T1描述/2=T2锚点」 | 均已过时（实际 T1/T2/T3） |

### 4. 当前阻塞与待办

- 🔴 **DashScope key 免费额度耗尽**（实测 403 `AllocationQuota.FreeTierOnly`）：smart_pick 降级为随机选词（t1/t2/t3 全 null），T2/T3/T4 提示不可用。需在阿里云百炼控制台充值或关闭「仅使用免费额度」。云函数用的是另一套 key（BACKEND.md 记录），需在控制台确认其额度。
- 🔴 相似度效果实测、颜色阈值调校、真机全面测试（B5 原有待办，未变）
- 🟡 T4 裁判在 t1 为 null 时被永久阻塞（getHint lvl3 要求 t1/t2/t3 非空）——建议改为 t2+t3 非空即可触发，或 t1 缺失时兜底生成
- 🟡 git 工作区有大量未提交改动（2026-07-16 之后的迭代），建议理一次 commit
- 🟢 用户战绩上云（openid 体系，P1 前置，方案见 PLAN.md）
