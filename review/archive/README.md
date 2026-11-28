# 历史审计归档

这里是**历史审计归档区**：仓库历轮审计、验收与迁移报告的归档位置，仅供追溯使用。

**这些报告反映的是撰写当时的状态，不代表现状。** 报告里的文件行号、缺口数量和
"待修复"结论大多已经过时，不应作为当前产品能力清单。现状请以
[`docs/features/`](../../docs/features/)、[`docs/user-journeys/`](../../docs/user-journeys/)
和仓库根目录 [`README.md`](../../README.md) 为准。

## 归档批次

| 批次 | 时间范围 | 内容 | 数量 |
|------|----------|------|------|
| 批次 1 | 2026-07-12 ~ 2026-07-24 | 安全最佳实践报告；Admin / UX / 安全第二轮审计；CMS 枚举迁移准备、Admin DTO 修复、前台硬编码修复等阶段性记录 | 9 篇 |
| 批次 2 | 2026-07-12 ~ 2026-11-15 | Web UX / Admin / Data API 审计；"文档 vs 现实""Feature 完整性""UX 状态机""移动端 + 暗色"四组审计及 result；CMS 三张审计；AI 功能审计；前端性能 / a11y / SEO / i18n 审计；安全审计（2026-07-23）；整体优化 synthesis；P0 / P1 改版与修复报告；v1.9 alpha 系列 ACCEPTANCE ×4；v1.9 批次计划、Claude 复核与状态记录；UX-AUDIT-2026-09-11；以及 `mocks/` 下的 8 个 HTML 原型稿 | 35 篇 md + 8 个 html |

批次 2 中 `mock-*.html` 原型稿用于验证当时的改版方向，最终落地的设计说明见
`review/redesign-spec.md` 与 `review/visual-redesign-2026-11-14.md`。

## 归档规则

- 新的审计结果先放在 `review/` 根目录，处理完成后用 `git mv` 移入本目录，保留提交历史。
- `review/` 根目录只保留仍在生效的文档（如 `redesign-spec.md`、`cms-design.md`、
  `visual-redesign-2026-11-14.md`）。
- 文件移入本目录后，相对路径前缀由 `../` 变为 `../../`，跨档互链需同步更新。
