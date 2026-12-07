# 后续安全任务 / Security follow-ups

## SR-SEC-001：旧 WebUI 路由来源校验（未实现）

0.12.1 审查项 8 明确不在本次代码范围。`/organize`、`/clarification/begin`、`/clarification/result` 及其他旧 WebUI 路由仍依赖现有 `isBrowserRequestAllowed`；loopback 连接不能单独证明请求来自可信 DSH 页面。请作为单独修复任务处理，勿把这份记录视为已经解决。

下一任务：盘点旧路由读写副作用；确定官方 `dsh-app://app` 与社区 localhost 的可信来源规则；拒绝跨站来源和简单表单请求；为缺少 Origin 的原生桥接确定可验证的身份规则；补充跨站请求、伪造 Origin、合法两种桌面客户端和旧接口兼容测试。不得在修复中放宽读取确认、ingress 令牌认证或 bridge descriptor。

**Status: deferred, not fixed.** Item 8 explicitly excludes legacy WebUI origin hardening from 0.12.1. `/organize`, `/clarification/begin`, `/clarification/result` and other legacy routes retain their existing guard. A loopback socket alone does not establish a trusted browser origin. Track a separate change covering the complete route inventory, trusted official/community origins, cross-site/simple-form rejection, native requests without Origin, regression tests and compatibility. Preserve consent, ingress authentication and the bridge descriptor contract.

## 目录竞态边界 / Directory race boundary

本次在打开目录前后、枚举后复核 inode/dev，并持有无跟随符号链接的目录文件句柄。Node 的公开 `opendir` API 不提供目录流 fd，macOS 的 `/dev/fd` 不能用于本实现的目录枚举，因此这些检查不是抵御恶意本地进程瞬间换出再换回（ABA）的原子目录沙箱。确认范围内的普通路径替换会被拒绝；若要求防御拥有项目写权限的并发攻击者，需要单独评估平台原生句柄相对操作，不能宣称现有零依赖检查能完全解决。

Directory identity is checked before/after opening and after enumeration while a no-follow directory handle is held. Node's public directory stream API exposes no fd, and the tested macOS `/dev/fd` cannot enumerate this directory handle. This is not an atomic sandbox against an adversarial local writer performing an ABA swap. Ordinary replacements are rejected. Full handle-relative enumeration needs separate platform work.
