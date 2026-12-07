# SpecsRelay for DeepSeek Harness

简体中文 | [English](README.en.md)

**把 DeepSeek 对话变成开发需求，交给 DSH Agent 执行。**

适用于 [DeepSeek Harness 官方桌面端](https://github.com/deepseek-ai/DeepSeek-Harness)及 [anywhere-labs 社区版 DSH Desktop](https://github.com/anywhere-labs/deepseek-harness-desktop)，省去手动复制长对话、重新解释需求的过程。

<a href="https://www.producthunt.com/products/specsrelay-for-deepseek" target="_blank" rel="noopener noreferrer"><img alt="Product Hunt 发布日排名第 66 名" width="250" height="54" src="assets/product-hunt-rank-66.svg"></a>

![SpecsRelay 将 DeepSeek 对话整理为需求并发送到 DSH Agent](assets/specsrelay-dsh-hero.png)

## 核心能力

- **一键整理**：从完整对话中提炼目标、约束和验收标准，按内容选用澄清、覆盖检查与修订梳理。
- **增强服务可切换**：长对话可选关闭、Jev 或自备 Laya 服务，筛选后由原整理模型生成需求。
- **随时澄清**：把待确认问题带回 DeepSeek，讨论后继续开发。
- **接续长任务**：整理当前进度，交给同一项目的新会话。
- **复用已有模型**：默认使用 DSH 已配置的模型，无需重复填 Key。

增强默认关闭。在侧栏展开“长对话增强”即可选择服务并保存；Jev 需要 TypeSafe Key，Laya 填写已启动的服务地址与可选模型名称。失败时使用完整对话整理。Jev 的会话接续分流另行开启。[配置与数据说明](docs/jev-features.md)

## 快速安装

**DeepSeek Harness 官方桌面端**：在应用的 **插件** 页面安装 `github:TinyPandaGame/SpecsRelay-DSH`，然后重启。官方版使用内置浏览器接口，不需要社区版的原生网页补丁。

**anywhere-labs 社区版 DSH Desktop**：客户端仍须具备 `desktopWebPanels`，见[修复与升级检查](docs/desktop-native-repair.md)。运行：

```sh
npx --yes github:TinyPandaGame/SpecsRelay-DSH install --app "/Applications/DSH Desktop.app"
```

安装后重启。[支持版本与安装详情](docs/usage.md#快速安装)

## 怎么用

1. 打开侧栏 **SpecsRelay**，登录 DeepSeek 并讨论想法。
2. 选择整理方式：默认 **DSH 模型（现有）**，也可切换为 **DeepSeek 网页**。点击 **整理当前对话**，核对需求、补充待确认问题。
3. 选择项目，点击 **发送到 DSH 并开始处理**。

## 0.12.0：网页整理与本地上下文

- **DSH 模型（现有）**使用已配置的模型，保留可选长对话增强。
- **DeepSeek 网页**在左侧原对话发送内置需求分析规则，等待回复结束，提取并校验 Handoff v1 JSON。格式错误最多修正两轮；仍失败时可以重试，或主动点击“改用 DSH 模型整理（调用 API）”。网页整理不调用 DSH、Jev 或 Laya API，但需要登录 DeepSeek，并受网页可用性、额度和输入长度限制。发送指令及修正会出现在原对话中。取消会停止后续步骤，不会撤回已发送消息或停止网页自身的生成。
- 网页可在整理期间提出只读上下文请求。右侧显示当前 DSH 项目、文件/目录及回发说明；只有点击 **确认读取并回发** 才读取内容并发送给 DeepSeek。拒绝会告诉网页保留缺失事实。读取与项目绑定，不使用待发送需求里指定的路径作为授权范围。

本地上下文协议（仅接受由以下标签组成的完整回复，最多三个标签；属性顺序与示例一致）：

```xml
<specsrelay-request type="read_file" path="README.md"/>
<specsrelay-request type="list_dir" path="src"/>
```

只支持项目内相对路径和 UTF-8 文本。禁止越界、隐藏目录、`.env` 等敏感文件、符号链接、硬链接及疑似凭据内容；每文件最多 32 KiB，每次合计最多 64 KiB，目录最多 200 项，最多三轮请求。每轮重新确认，旧确认不能重复使用。文件名与内容检查不能识别所有业务机密，请只批准适合发送给 DeepSeek 的内容；插件不执行网页要求的命令或写文件。

**接续压缩**先去除同一轮内相邻重复段落和长代码块，再由现有接续模型提取结论、已确认决策、未决问题和必要下一步。保留原接续包字段、原会话指纹及核对项目后执行的规则。新会话的接续消息顶部显示“原文 → 整理输入 → 接续包”字符数；统计不含执行提示，使用 JavaScript 字符长度，不等于 token 用量，短对话的结构化包可能比原文更长。接续仍使用 DSH 模型，不属于网页零 API 模式。

开发验证：`node --test`。自动化测试使用模拟网页/模型及临时项目；登录后的真实网页选择器、生成状态和完整对话质量仍需在官方版与社区版手动验收。

## 文档

[使用指南](docs/usage.md) · [可选增强配置（Jev / Laya）](docs/jev-features.md) · [数据与安全](docs/usage.md#数据与安全) · [更新记录](CHANGELOG.md)

[MIT 开源](LICENSE) · 独立社区插件，非 DeepSeek 官方产品。

### 本地资料识别边界

文件名检查也拒绝 `*.env`、`env.*`、`prod.env`，内容检查包含 AWS secret、带密码的连接串、Slack token、live key 和 GCP 服务账号私钥。`<your token>` 等明确占位说明可以保留。检查是启发式规则：仍可能漏掉拆分/编码/混淆的密钥、未覆盖的服务格式、极短口令、无凭据特征的业务机密，也可能误拒绝看起来像真值的示例。不能据此断言文件无秘密；确认框只批准列出的本次读取和回发。
