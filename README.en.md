# SpecsRelay for DeepSeek Harness

[简体中文](README.md) | English

**Turn DeepSeek conversations into requirements your DSH Agent can execute.**

A plugin for the official [DeepSeek Harness Desktop](https://github.com/deepseek-ai/DeepSeek-Harness) and [community DSH Desktop by anywhere-labs](https://github.com/anywhere-labs/deepseek-harness-desktop), saving you from copying long chats and explaining the task again.

<a href="https://www.producthunt.com/products/specsrelay-for-deepseek" target="_blank" rel="noopener noreferrer"><img alt="Product Hunt launch rank number 66" width="250" height="54" src="assets/product-hunt-rank-66.svg"></a>

![SpecsRelay organizes a DeepSeek conversation and sends it to a DSH Agent](assets/specsrelay-dsh-hero.png)

## Highlights

- **Organize in one click**: extract goals, constraints and acceptance criteria, selecting clarification, coverage checks and revision reconciliation according to the content.
- **Switch enhancement services**: choose Off, Jev or your own Laya service for long-conversation evidence selection; the existing organizer writes the requirements.
- **Clarify as you go**: take open questions back to DeepSeek, then continue development.
- **Continue long tasks**: hand off current progress to a new session in the same project.
- **Reuse your model**: the default workflow uses your DSH model without entering its Key again.

Enhancement is off by default. Expand its sidebar settings, choose a service and save. Jev requires a TypeSafe Key; Laya takes a running service URL and optional model name. Failures fall back to the full conversation. Jev continuation routing is enabled separately. [Setup and data handling](docs/jev-features.en.md)

## Quick install

**Official DeepSeek Harness Desktop**: open the app's **Plugins** page, install `github:TinyPandaGame/SpecsRelay-DSH`, then restart. Official Desktop uses its built-in browser API and needs no community native-page patch.

**Community DSH Desktop by anywhere-labs**: the client must provide `desktopWebPanels`; see [repair and upgrade checks](docs/desktop-native-repair.md). Run:

```sh
npx --yes github:TinyPandaGame/SpecsRelay-DSH install --app "/Applications/DSH Desktop.app"
```

Restart afterward. [Supported versions and installation](docs/usage.en.md#quick-install)

## How to use

1. Open **SpecsRelay** in the sidebar, sign in to DeepSeek and discuss your idea.
2. Choose **DSH model (existing)**, the default, or **DeepSeek webpage**. Select **Organize current conversation**, review requirements and resolve open questions.
3. Choose a project and select **Send to DSH and start**.

## 0.12.1: webpage organization fixes

- Locate icon-only send/stop controls within the composer, excluding attachment/thinking/search toggles. Ambiguous candidates fail without clicking.
- Completion requires an enabled send control, the last turn's own toolbar and stable content for at least four seconds. Code-block copy controls do not count. Developers can set `createWebOrganizer({ stableWindowMs })` (default/minimum 4000 ms). Unknown structures or disabled controls wait and eventually time out instead of guessing.
- Recapture, API organization, repeated webpage organization and continuation filter automation/file-return turns and their assistant replies before enhancement or model calls. Legacy unstructured imports conservatively omit everything after an automation marker to prevent forged headers inside file text; recapture preserves later genuine turns. This does not delete DeepSeek history: the webpage service still holds previously approved data.
- Consent waiting does not consume the three-minute per-step deadline. UI heartbeats run every 20 seconds; more than 60 seconds without one releases the lock and invalidates old consent. Close, sleep or prolonged disconnection requires a new run.
- Single-quoted read tags or surrounding prose enter the shared two-repair budget without reading files. A fourth context request asks for a final Handoff instead; missing facts remain for local inspection.
- Share the requirement quality policy with Chrome. Organizer output drops null optional source fields, rejects other non-string values and permits at most three clarification questions. Legacy Handoff 1.0 imports, PROTOCOL_VERSION=1 and descriptor fields remain compatible.

Validation: 152 automated tests and eight live Chrome contract comparisons pass. Simulated webpages are not real-client acceptance. The CUA helper could not start, so signed-in official/community verification remains pending. See [security follow-ups](docs/security-followups.md) for legacy origin checks and directory race limits, and the [independent review prompt](docs/review-0.12.1.md) for commands and manual steps.

## 0.12.0: webpage organization and local context

- **DSH model (existing)** retains your configured model and optional long-conversation enhancement.
- **DeepSeek webpage** sends the bundled analysis rules to the original conversation, waits for a completed reply, then extracts and validates Handoff v1 JSON. It allows at most two repair rounds. On failure, retry or explicitly choose the DSH model fallback (which calls the API). Web organization calls no DSH, Jev or Laya API; it requires a signed-in, available DeepSeek webpage and remains subject to its quotas and input limits. Instructions and repairs appear in the conversation. Cancel stops subsequent plugin steps; it does not retract messages or stop the website's own generation.
- During organization the page may request read-only project context. The sidebar displays the current DSH project, operations and relative paths. Only **Confirm read and send back** reads the requested content and sends it to DeepSeek. Denial tells the page to leave missing facts unresolved. The current DSH session determines the project boundary, never a path proposed by the webpage.

A request reply must consist solely of up to three tags, with attributes in this order:

```xml
<specsrelay-request type="read_file" path="README.md"/>
<specsrelay-request type="list_dir" path="src"/>
```

Only project-relative paths and UTF-8 text are supported. Escapes, hidden directories, sensitive files such as `.env`, symlinks, hard links and suspected credentials are rejected. Limits: 32 KiB/file, 64 KiB/round, 200 entries/directory and three rounds. Every round needs new consent; confirmations cannot be replayed. Filename/content checks cannot detect every business secret: approve only material suitable for sending to DeepSeek. No shell execution or file-writing protocol exists.

**Continuation compression** removes adjacent repeated paragraphs within a turn and long code blocks before the existing continuation model extracts conclusions, confirmed decisions, unresolved questions and necessary next steps. Packet fields, original-source fingerprints and verify-first execution rules are preserved. The new session's handoff message reports original → prepared input → packet character counts, excluding execution instructions. Counts use JavaScript string length, not tokens; a structured packet can exceed a very short source. Continuation still uses the DSH model and is separate from zero-API webpage organization.

Developer validation: `node --test`. Automated coverage uses simulated pages/models and temporary projects. Signed-in webpage selectors, completion indicators and end-to-end semantic quality still require manual checks in both Desktop clients.

## Documentation

[User guide](docs/usage.en.md) · [Optional enhancement (Jev / Laya)](docs/jev-features.en.md) · [Data and security](docs/usage.en.md#data-and-security) · [Changelog](CHANGELOG.en.md)

[MIT licensed](LICENSE) · Independent community plugin; not an official DeepSeek product.

### Local context detection limits

Filename checks also reject `*.env`, `env.*`, and `prod.env`. Content checks cover AWS secrets, password-bearing connection strings, Slack tokens, live keys, GCP service-account private keys, Bearer tokens, token_-prefixed values and SECRET_KEY assignments. Explicit placeholders such as `<your token>` are allowed. These are heuristics: split, encoded or obfuscated secrets, unsupported provider formats, very short passwords and confidential business data without credential patterns may be missed; realistic examples may be rejected. A passed check does not prove a file contains no secrets. Consent covers only the listed read and return operation.
