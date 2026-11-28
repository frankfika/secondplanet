# SecondPlanet 视觉重做 — 体检 + 底座收口(2026-11-14)

> 执行:「用 visual design skill 对整个项目做进一步的优化和重新设计」
> 阶段一(本轮已完成):底座收口 —— 让「重新设计」变成改一个文件的事
> 阶段二(待 Frank 拍板视觉方向):见 §6

---

## 1. 体检结论:一个项目里同时跑着三套视觉语言

| 层 | 样本 | 特征 |
|---|---|---|
| **token 层** `src/styles/tokens.css` + `tailwind.config.js` | spec §2.1 | teal 品牌色 / rounded-xl / shadow-sm,写得很完整 |
| **组件层** `src/components/ui/*` | `Card.tsx:61` | 圆角 + token,跟 spec 一致 |
| **页面层** `src/features/**` | `HomePage.tsx:1111` | 直角、硬边框、硬编码 hex,**跟 spec 完全相反** |

量化(`apps/web/src`,177 个 ts/tsx):

| 指标 | 数值 |
|---|---|
| tsx 文件总数 | 158 |
| 含硬编码 hex 的文件 | **90** |
| 硬编码 hex 总处数 | **2,141** |
| 其中 `#171717` | **1,118** |
| `#666666` / `#EEEDE9` / `#F5F4F0` | 334 / 197 / 106 |
| `brand-*` token 全站使用次数 | **2** |
| 页面层 `rounded-*` 使用次数 | **0** |
| 页面层把底色写死(背景破坏暗色) | **31 个文件** |

⇒ token 层写了但基本没被用;改一次主题色要全局搜索替换 2,141 处。

---

## 2. 三个可见缺陷(都是渲染截图里看出来的,不是读代码猜的)

### 2.1 暗色模式整页不翻 —— 顶栏变黑,正文还是米色

`features/home/HomePage.tsx:1083` 把整页底色写死成 `bg-[#F5F4F0] text-[#171717]`,不随 `<html class="dark">` 变化。
31 个文件同样把页面/区块底色写死(列表见 §2.1)。

截图证据:暗色下顶部导航已是深色,正文仍是浅米色 —— 视觉撕裂。

历史:`review/archive/audit-mobile-darkmode-result.md:39` 早已记录「admin 完全没有 dark: 变体」,**但从未修**。

### 2.2 Hero 主标题下划线切穿中文字身

`HomePage.tsx:1111` 原为 `underline underline-offset-4 decoration-4`:
4px 粗线 + 4px 偏移,在 60px 中文标题上直接压过「让」「代」的字脚,看起来像删除线而不是下划线。

### 2.3 spec 与实现漂移

- `review/redesign-spec.md:39` §2.1 写品牌色 teal `#1D8C80`,实际 `tokens.css:23` 是蓝 `#3B82F6`;
- §2.5 写「卡片 `rounded-xl`」,页面层 0 处圆角;
- `tailwind.config.js` 的 `shadow-glow` 还留着 teal 通道值(`29 140 128`),与 brand-500 对不上。

⇒ 项目自带 spec 描述的其实是一套**没人实现**的设计;实现是另一套(黑白 brutalist)。

---

## 3. 本轮已落地:底座收口(与视觉方向无关,三种方向都要做)

**核心思路**:先把「代码里写死的颜色」全部换成「token 化的颜色」,并把 token 的中性阶**对齐成项目实际在用的色值**。
之后换视觉方向 = 只改 `tokens.css` 一个文件,全站跟着变。

### 3.1 改动

| 项 | 数量 | 说明 |
|---|---|---|
| 硬编码 hex → token | **2,160 处 / 88 文件** | `text-[#171717]` → `text-neutral-900` 等 |
| `bg-white` → `bg-neutral-0` | 266 处 | 白底随主题翻成暗底 |
| `text-white` → `text-neutral-0` | 227 处 | **仅限反色底**(同段 class 里有 `bg-neutral-9xx`) |
| 保留 `text-white` | 87 处 | 彩色底(红/绿/金)15 处 + 图片遮罩 72 处 —— 白字在那两种场景是对的,翻了反而看不清 |
| `rgba(23,23,23,…)` → `rgba(var(--neutral-900-rgb),…)` | 5 处 | hero 径向渐变 |
| `tokens.css` 中性阶对齐 | 10 阶 | `:root` 改成项目真实在用的 `#171717 / #262626 / #3A3A38 / #666666 / #A8A6A0 / #D8D6CF / #EEEDE9 / #F5F4F0` |

### 3.2 新增工具(可重跑、幂等、CI 可守)

```
apps/web/scripts/migrate-hex-to-tokens.mjs        # hex → token
apps/web/scripts/migrate-literals-to-tokens.mjs   # white/black 字面量 → token
pnpm tokens:check      # CI 门禁:有新的硬编码颜色就 exit 1
pnpm tokens:migrate   # 全量重跑
```

`tokens:check` 已实跑通过:残留 0、幂等(重跑 0 改动)。

### 3.3 顺带修掉

- `ErrorPages.test.tsx:105-106` 断言写死 `bg-[#171717]`,随组件改成断言 `bg-neutral-900`;
- Hero 下划线 → `decoration-2 underline-offset-[0.32em]`(em 相对,随字号缩放),不再切字脚。

---

## 4. 验证(全部实跑)

| 检查 | 结果 |
|---|---|
| `tsc --noEmit` | 0 错 |
| `vitest run` | **339 passed / 9 skipped**,0 失败 |
| `vite build` | ✓ |
| `playwright test` | 改前 **14 failed / 35 passed**,改后 **同一组 14 failed / 35 passed**(逐条比对,0 回归) |
| 亮色像素 | 12% fuzz 下 **0 像素差**;实际偏移 1–2/255(243,242,238 → 245,244,240),hero 区域逐像素一致 |
| 暗色像素 | 修复前「整页不翻」→ 修复后按钮/文字/FAB/卡片全部正确翻转 |

那 14 个 e2e 失败是**既有失败**:登录与列表断言需要真实后端,而本机 MySQL(3307)/Redis(6380)没有监听、Docker 也不可用。已用 `git stash` 跑改前基线逐条比对确认。

---

## 5. 本轮没能验证的(诚实交代)

- **数据驱动区域的视觉验收没做**:课程列表 / 详情 / 黑客松 / 学位都依赖 API,本机起不来后端,截图里是「加载中 / 服务暂不可用」空态。底座改动对这些页是同构的(token 替换),但**具体排版效果没肉眼验收过**。
- 14 个 e2e 失败场景同样没跑通,因此**登录后页面**、**管理后台**的暗色表现只有代码层保证,没有截图证据。

---

## 6. 待 Frank 拍板:视觉方向(阶段二)

底座已就绪,三选一,改法如下:

**A. 现代柔和(skill 默认)**——圆角 `rounded-2xl` + 弥散阴影 + 单一强调色 + 拉丁字体换 Outfit(中文仍走 PingFang SC)
影响:`tokens.css` 圆角/阴影两段 + 字体栈 + 强调色;页面层圆角类名批量补;首页/课程列表/详情/学位/黑客松 5 个页面重排。

**B. 克制冷峻(项目自带 spec 原案)**——直角 + 细边框 + teal `#1D8C80` 品牌色,向 Linear/Vercel 看齐
影响:`tokens.css` brand 一族改成 teal + `--shadow-glow` 通道值同步;`tailwind.config.js` 的 glow 残留一起改;强调色相关的徽章/图标色相跟着换。

**C. 保留 brutalist,只修密度/对比度/一致性**——形态不动,只做排版密度、CJK 行高、留白、焦点态、文案层级
影响:不动 token 值,只改排版;量最小,但「重新设计」的观感也最弱。

---

## 7. 剩余可优化清单(按 skill 的 anti-slop 清单,等方向定了再动)

1. `src/routes/design-system.tsx:88-300` —— 6 个等分卡片(3×2),skill 明确禁「3 等分卡片一行」;且 Tokens 段的说明文字还写着「spec §2.1」,已与实现漂移。
2. 字体:全站 `Inter`(skill 明令禁用),拉丁字重可用 `Outfit` 替换;中文走 PingFang SC 不受影响 —— 但 CJK 标题与拉丁混排的字重观感要单独验。
3. CJK 密度:skill 给 CJK 的行高/字号区间比项目现状更紧(`line-height 1.5–1.65`、正文 14–15px、段间距 8–12px),当前 spec §2.4 用的是 16/24。
4. 页面级底色写死的历史包袱已清零,但 `features/admin/**` 与 `features/dashboard/**` 仍有大量 `text-white/xx` 叠加在图片上,暗色下的遮罩强度要单独看。
5. `review/redesign-spec.md` 与实现的漂移需要二选一:改 spec 迁就实现,或改实现迁就 spec。**建议改 spec**(它是 2026-07 的旧稿,实现已经跑在前面)。
