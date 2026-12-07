# 0.12.1 独立检验检测提示词

请作为独立审查 Agent，审查 SpecsRelay-DSH 的 `codex/web-organizer-0-12` 分支 0.12.1。不要推送、发布或读取用户真实凭据；Chrome 仓库仅作只读对照，不修改。先读 AGENTS.md、README、双语 CHANGELOG，以及下列实现和相关测试。遵守仓库的 GitNexus 影响分析与提交规则。

当前可复现基线：`node --test` 共 **151 项，151 通过，0 失败，0 跳过**；50 个 JavaScript 文件语法检查通过。另有 **8 组** Chrome 整理/旧导入契约和完整 spec-policy 字节对照。模拟 DOM、模拟宿主和临时文件测试不是实机端到端验证。此前 CUA 报 `failed to start helper: No such file or directory (os error 2)`，未能确认当前真实网页 DOM 或宿主版本。

## 逐项核对

1. `lib/native-browser.js`、`lib/deepseek-composer.js`：在输入框 composer 范围内优先使用文字/aria，纯图标路径检查 SVG、右下位置和最后可点击控件；附件、深度思考、联网搜索及开关不被点击。禁用时等待；多个候选报错。测试没有虚构 data-testid。保留原生 textarea setter、input/change、contenteditable insertText、写后核验、草稿保护、原对话绑定及单次点击确认。
2. `lib/web-organizer.js`：纯图标停止（含圆角 path）和禁用发送均不能算完成；仅最后消息自身操作栏有效，代码块复制按钮无效；发送恢复可用且内容稳定默认至少 4000 ms，配置不得小于 4000 ms。生成中停顿超过稳定窗口仍不完成。抓取后的二次探测必须保持一致。
3. `lib/organizer-content.js`、`index.js`、`lib/continuation.js`：自动整理、修复、本地回传和随后一条助手消息不进入新的抓取来源、API 模型、增强服务、网页重整的明确来源或 continuation。检查文件内容伪造 User/Assistant 标题不能逃出过滤。结构化抓取保留后续真实用户讨论；旧纯文本标记后的尾部被保守省略。页面历史未被删除，网页服务仍持有之前批准回传的数据，不能宣传为从服务端撤回。
4. `lib/local-context.js`：验证 aws_secret_access_key、带密码连接串、xoxb-/xoxp-、rk_live_/sk_live_、GCP service_account/private_key，以及 *.env、env.*、prod.env；明确占位如 <your token> 不使整份文档拒绝，但同文档其他真实样式的值必须阻止回传。仅用虚构测试值。README 必须说明编码/拆分/未覆盖格式、短口令和业务机密盲区。
5. 确认框等待不占每步 3 分钟时限；界面 20 秒心跳，即使停在确认框也继续。超过 60 秒无心跳释放锁；旧 runId、错误会话、旧 approvalId 不能复活或读取。取消、完成和组件卸载停止心跳；确认与读取不靠超时自动同意。
6. 目录打开前后、枚举后核对 inode/dev，无跟随打开且保持句柄；符号链接/目录替换用例必须失败。审查 docs/security-followups.md 的 ABA 竞态边界，不把复核描述成原子沙箱。
7. 单引号、夹带说明的标签进入共享最多两轮修复，不直接读取；标签出现在合法 Handoff JSON 字符串中只是数据。第四次读取请求不再弹出授权或读取，要求最终 Handoff；缺失事实放 local_context_needed，再次超限不能无限循环。
8. 旧 `/organize`、`/clarification/begin` 等来源检查只记录为 SR-SEC-001 后续任务。本次不得偷偷扩大代码修复范围，也不得将其标记为已解决。
9. 对照 Chrome 的 spec-policy.js 和 handoff.js：SPEC_CORE_POLICY 进入 prompt；source 字段必须为字符串的说明；整理结果已知可选 source null 字段省略，其他非字符串拒绝；整理输出最多三个澄清问题。HANDOFF_VERSION=1.0 不变；旧 parseHandoff 导入保持 Chrome 原语义。离线契约和显式实时对照都通过。

## 命令

在 SpecsRelay-DSH 根目录运行：

```sh
git status --short --branch
git log --oneline d8245de..HEAD
git diff --check d8245de..HEAD
git ls-files -z '*.js' '*.mjs' '*.cjs' | xargs -0 -n 1 node --check
node --test
node scripts/check-handoff-parity.mjs ../SpecsRelay-Chrome
npm pack --dry-run --json
```

Chrome 不在相邻路径时，将实时对照命令参数改为其真实根目录；缺少对照仓库须明确标为未验证，不能只用离线基准宣称跨端一致。完整测试需要临时 loopback HTTP 服务；权限失败属于环境阻断，不能当作通过。打包预检仅查看清单，不发布。检查包内无 .env、私钥、运行时 bridge descriptor、.codex/private-docs、借鉴跟踪清单或其他个人配置；检查实际打包文本是否含凭据，但不要输出疑似密钥。核对 package.json 与 PLUGIN_VERSION=0.12.1、零依赖 ESM、PROTOCOL_VERSION=1、descriptor 字段和权限不变。

## 两种桌面端分别实机验证

在官方 DeepSeek Harness（official-browser bridge）和社区 DSH Desktop（native web panels）中分别完成以下步骤，记录应用版本、平台、登录状态和网页变化。只在隔离测试项目/对话中使用虚构资料；不得向网页发送私人文件或启动真实项目的执行任务。

1. 验证原 DSH 模型整理和设置切换，再选择 DeepSeek 网页。观察纯图标发送按钮；附件、深度思考和联网搜索保持正常。已有未发送草稿时应阻止覆盖。页面发送后只出现一条本次标记消息，不双击重发。
2. 生成一段带长代码块的回复：代码块先出现复制按钮时不能提前抓取。观察停止图标、禁用状态、最后回复自身操作栏以及发送恢复；若生成中发生超过 4 秒的停顿，仍应等待。最终至少稳定 4 秒后提取 Handoff。特别记录空输入时真实发送按钮是否一直 disabled：若因此永远不完成，列为实机失败，不能修改测试断言掩盖。
3. 让网页请求测试 README。确认前验证没有文件读取/回发；分别点击拒绝、确认。确认框停留至少 11 分钟且界面保持连通，确认后仍可继续。另一次阻断 UI 心跳超过 60 秒，恢复后旧确认无效，新整理可开始。关闭侧栏、切换项目/对话也不能错读或错发。
4. 文件包含独特虚构标记 LOCAL_TEST_ONLY。回传后继续普通讨论，再次抓取和整理，检查 API/增强输入及 continuation 不含原始回传与自动 JSON；后续真实用户要求仍保留。再次网页整理只把过滤后的来源附入指令，但旧页面历史仍存在。
5. 在测试项目验证 ../ 越界、绝对/编码路径、隐藏文件、上述 env 命名、符号链接、硬链接、超大/二进制文件、目录替换和虚构凭据拒绝。用户未点击、拒绝、过期、重复确认都不得读取；单引号/说明文字进入修复，第四轮只请求最终 Handoff。
6. 验证 JSON 错误最多修复两轮；失败后只有用户点击回退才调用 DSH 模型。核对 clarification 往返、continuation 新会话与原项目绑定、ingress /v1/captures 和 /v1/handoffs 的令牌校验、PROTOCOL_VERSION 和 bridge descriptor。避免为了回归而启动未经授权的实际 Agent 工作。

输出：逐项“通过/失败/未验证”、具体证据、风险和未完成项。将模拟测试与真实网页登录验收分开。未能启动客户端、登录或缺少控件证据时标为未验证，不能从 151 项测试推导实机已通过。提出修复建议先说明增量价值、已有机制冲突和范围；未经要求不要推送或发布。
