# 贡献指南

SecondPlanet 平台（第二星球）是 SecondPlanet 团队的私有仓库，面向内部开发与受邀协作者。

## 工作流

1. 先建 Issue，说明用户问题和预期行为。
2. 从 `main` 切短生命周期分支，命名 `feature/<scope>` 或 `fix/<scope>`。
3. 改代码同时补测试和文档；非平凡逻辑至少留一个可运行的检查。
4. 提 PR 前确认 `pnpm test` 与受影响包的单测通过。
5. 维护者合并。

## 代码归属

本仓库代码按 SecondPlanet 专有许可证发布，不授予任何开源授权。外部贡献需先签署 CLA；未经书面许可，不把代码重新授权到第三方许可证。

## 不接受的内容

- 真实账号、Token、API key、客户数据、模型 prompt；
- 客户名称、个人数据；
- 只隐藏 UI、但仍把私有代码打进产物的功能开关；
- 让基础安全或数据完整性弱于合理生产要求的修改。

## 合并前自检

```bash
pnpm test              # 仓库级门禁（含 deploy 冒烟测试）
bash scripts/scan.sh   # 密钥与依赖协议扫描（需要 node_modules）
```

## 自动合并

给 PR 打上 `automerge` 标签后，`.github/workflows/auto-merge.yml` 会在该 PR 提交上的所有工作流（CI、Go API）全部转绿时，自动用 merge commit 合并。没有这个标签的 PR 不会被自动合并。
