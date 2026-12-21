# 版本规则（自 v2.0.0 起）

本仓库：rclaw-sdk-web

版本号形如 MAJOR.MINOR.PATCH。

- hotfix：只改最后一位 —— 2.0.1、2.0.2 …
- 小版本：改中间一位 —— 2.1.0、2.2.0 …
- 大版本：改第一位 —— 3.0.0（不兼容或重大重构）

封版动作：改版本号 → 提交（chore(release): vX.Y.Z）→ 打 annotated tag vX.Y.Z。

六个库（4 个后端 + SDK + App）发布时版本号保持一致；某个库单独 hotfix 时只动该库的 PATCH 位。

## 版本历史

| 版本 | 日期 | 说明 |
|---|---|---|
| v2.0.0 | 2026-10-16 | 首个 v2 封版（六个库统一）：唤醒阶段码 AWAKEN_CODES + SystemText 的 awaken.* 中英文 |
