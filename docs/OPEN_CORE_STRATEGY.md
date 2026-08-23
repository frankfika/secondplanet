# SecondPlanet Open Core Strategy

## 仓库角色

| 仓库 | 可见性 | 许可证 | 职责 |
| --- | --- | --- | --- |
| [`SecondPlanet/community`](https://github.com/SecondPlanet/community) | Public | AGPL-3.0 | 可独立部署的社区核心、公开 Issue/PR、社区 Release |
| `SecondPlanet/enterprise` | Private | Proprietary | 企业扩展、商业交付、兼容门禁、企业 Release |
| `SecondPlanet/website` | Private | Proprietary | 官方网站与 Enterprise Demo；当前仅保留仓库边界，暂不开发 |

官网不放在任何产品 branch 中，而是作为同一 GitHub Organization 下的独立私有仓库维护。当前产品部署可以作为企业版 Demo，但不是社区源码的发布来源。

## 为什么不是两个 branch

Git branch 只用于开发和发布，不作为许可证或访问控制边界。Enterprise 源码不得进入 Community 仓库的任何 branch、tag、PR artifact 或 Git object。两个发行版使用独立 GitHub 仓库、独立 Actions、独立镜像和独立 Release。

## 协作模型

Community 是公共核心的上游，Enterprise 是兼容消费者：

```text
SecondPlanet/community:main
          │
          ├── tag vX.Y.Z
          │        │
          │        └── Enterprise 升级 coreVersion 并运行兼容门禁
          │
          └── 公共缺陷修复 <── Enterprise 中发现的公共问题脱敏回流
```

### 社区到企业

1. Community PR 合并并通过社区 CI。
2. Community 发布不可变 tag `vX.Y.Z`。
3. Enterprise 创建 `chore/community-vX.Y.Z` 升级分支。
4. 运行 Community 全量测试、Enterprise 测试、schema expand 兼容和镜像扫描。
5. 合并后发布 `vX.Y.Z-enterprise.N`。

### 企业到社区

1. 先判断缺陷是否属于公共核心。
2. 删除客户数据、私有模块名、内部地址和安全敏感上下文。
3. 在 Community 创建 Issue/PR 并补公共回归测试。
4. Community 合并后，Enterprise 再通过正式 core 升级吸收修复。

紧急安全修复可以先在私有仓止血，但必须在协调披露窗口内形成不泄密的社区补丁。

## 版本兼容

- Community：`v1.8.0`
- Enterprise：`v1.8.0-enterprise.1`
- Enterprise manifest 必须记录精确 `coreVersion` 和 Community commit SHA。
- Community schema 不得引用企业表；企业迁移只能 expand Community schema。
- Community 构建不得 import Enterprise package。
- Enterprise 无授权时不得伪装成 Community；授权失效采用明确降级，不锁死客户数据导出。

## 代码边界迁移

当前仓库是企业版完整基线。社区技术预览发布前按以下顺序拆分：

1. 提取无企业依赖的共享 DTO、认证、课程、学习进度和基础 CMS。
2. 提取 AI 自建课程 BYOK 基础闭环、Tutor、测评和基础内容安全。
3. 为 Enterprise 定义 edition/entitlement 接口，移出组织、SSO/SCIM、高级 RBAC、审计、预算治理、HA 运维和白标实现。
4. 建立“Community 独立构建”与“Enterprise 消费指定 Community tag”两条 CI。
5. 通过 secret/PII/license scan 后才把代码推入公开仓。

在完成第 5 步前，公开仓必须明确标记为不可部署预览，不得复制当前企业仓历史或以 feature flag 假装完成源码隔离。

## 发布所有权

- Community Release Notes 只描述公开能力。
- Enterprise Release Notes 可以引用 Community tag，再描述专有增量。
- 两个版本的数据库迁移、容器镜像和 SBOM 分开发布。
- SecondPlanet / 第二星球商标不随源码许可证授权。
