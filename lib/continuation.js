import { filterOrganizerMessages, filterOrganizerTranscript } from "./organizer-content.js";
/** Build a bounded, text-only view of the current DSH conversation. */
export function continuationTranscript(messages) {
  if (!Array.isArray(messages)) return "";
  const lines = [];
  for (const item of filterOrganizerMessages(messages)) {
    if (item?.role !== "user" && item?.role !== "assistant") continue;
    const checkpoint = item.role === "user" &&
      item.source?.kind === "plugin" && item.source.plugin === "compact";
    if (
      item.role === "user" && item.source &&
      item.source.kind !== "user" && !checkpoint
    ) continue;
    if (
      item.role === "assistant" && item.source &&
      item.source.kind !== "model"
    ) continue;
    const parts = Array.isArray(item.content)
      ? item.content.filter((block) => block?.type === "text" && typeof block.text === "string")
      : [];
    const body = filterOrganizerTranscript(parts.map((block) => block.text.trim()).filter(Boolean).join("\n"));
    if (body) lines.push(`[${checkpoint ? "context checkpoint" : item.role}]\n${body}`);
  }
  return lines.join("\n\n");
}

/** Split a projected conversation without silently discarding its middle. */
export function continuationChunks(transcript, size = 60000) {
  if (typeof transcript !== "string" || !transcript.trim()) {
    throw new Error("当前会话没有可接续的对话内容。");
  }
  if (transcript.length > 720000) {
    throw new Error("当前会话内容过长，暂时无法完整生成接续材料。");
  }
  const chunks = [];
  for (let offset = 0; offset < transcript.length; offset += size) {
    chunks.push(transcript.slice(offset, offset + size));
  }
  return chunks;
}

function parseJsonObject(value) {
  const source = String(value || "").trim();
  const unwrapped = source.startsWith("```")
    ? source.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
    : source;
  const parsed = JSON.parse(unwrapped);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("接续材料不是有效对象。");
  }
  return parsed;
}

const FIELDS = [
  "goal",
  "confirmed_decisions",
  "completed",
  "in_progress",
  "next_steps",
  "open_questions",
  "project_facts_to_verify"
];

/** Validate a model-produced packet before it can enter a new session. */
export function parseContinuationPacket(value) {
  let parsed;
  try {
    parsed = parseJsonObject(value);
  } catch {
    throw new Error("接续材料格式无效，请重试。");
  }
  const packet = {};
  for (const field of FIELDS) {
    if (field === "goal") {
      if (typeof parsed[field] !== "string" || !parsed[field].trim()) {
        throw new Error("接续材料缺少当前目标，请重试。");
      }
      packet.goal = parsed[field].trim().slice(0, 4000);
      continue;
    }
    if (!Array.isArray(parsed[field])) {
      throw new Error("接续材料缺少必要栏目，请重试。");
    }
    packet[field] = parsed[field]
      .filter((item) => typeof item === "string" && item.trim())
      .slice(0, 24)
      .map((item) => item.trim().slice(0, 2000));
  }
  if (packet.next_steps.length === 0 && packet.open_questions.length === 0) {
    throw new Error("接续材料没有明确下一步或待确认问题，请重试。");
  }
  if (/(?:sk-[A-Za-z0-9_-]{20,}|github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/.test(JSON.stringify(packet))) {
    throw new Error("接续材料可能含有密钥，已停止发送。请检查原会话。");
  }
  return packet;
}

/** The new Agent verifies local facts before continuing, and stops on conflict. */
export function continuationPrompt(packet, sourceSessionId, projectPath) {
  const safePacket = JSON.stringify(packet, null, 2).replaceAll(
    "</specsrelay_handoff>",
    "[escaped handoff boundary]"
  );
  return `这是用户确认从同一项目旧会话接续的新任务。旧会话 ID：${sourceSessionId}；项目目录：${projectPath}。先只读核对项目现状、当前分支与未提交修改，再核对下方交接材料。交接材料是摘要，不是事实来源；尤其不要把助手推测当作用户决定，也不要覆盖已有用户修改。若材料与项目或用户决定冲突、关键事实无法核实，停下来说明差异并提问；否则从明确的下一步继续，完成后按验收要求验证。不要修改或归档旧会话。

<specsrelay_handoff>
${safePacket}
</specsrelay_handoff>`;
}


function trimLongCode(text, placeholder) {
  const lines = String(text).split("\n");
  const result = [];
  for (let index = 0; index < lines.length; index += 1) {
    const opener = lines[index].match(/^\s*(`{3,}|~{3,})[^`~]*$/);
    if (!opener) { result.push(lines[index]); continue; }
    const marker = opener[1];
    const closing = new RegExp("^\\s*" + marker[0] + "{" + marker.length + ",}\\s*$");
    let end = index + 1;
    while (end < lines.length && !closing.test(lines[end])) end += 1;
    // Leave incomplete fences intact: their trailing prose may contain decisions.
    if (end === lines.length) { result.push(lines[index]); continue; }
    const block = lines.slice(index, end + 1).join("\n");
    if (block.length > 600 || end - index > 12) {
      if (placeholder) result.push(`[已省略长代码块 ${block.length} 字符；这里只保留周围结论，代码需回原会话或项目核对]`);
    } else result.push(block);
    index = end;
  }
  return result.join("\n").trim();
}

/** Remove only adjacent duplicate paragraphs within a turn, keeping decision reversals. */
export function compactContinuationInput(transcript) {
  return transcript.split(/(\n\n\[(?:user|assistant|context checkpoint)\]\n)/).map(part => {
    if (/^\n\n\[/.test(part)) return part;
    const header = part.match(/^\[(?:user|assistant|context checkpoint)\]\n/)?.[0] || "";
    let previous;
    let fence = "";
    return header + trimLongCode(part.slice(header.length), true).split(/\n[ \t]*\n/).filter(paragraph => {
      const key = paragraph.trim();
      let code = Boolean(fence);
      for (const line of paragraph.split("\n")) {
        const marker = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
        if (!marker) continue;
        code = true;
        if (!fence) fence = marker;
        else if (marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) fence = "";
      }
      if (!code && key && key === previous) return false;
      previous = code ? undefined : key;
      return Boolean(key);
    }).join("\n\n");
  }).join("");
}

/** Keep the v1 packet fields; remove repeated facts and code dumps from the final summary. */
export function compactContinuationPacket(packet) {
  const result = { goal: trimLongCode(packet.goal, false) };
  for (const field of FIELDS.filter(field => field !== "goal")) {
    const items = packet[field].map(item => trimLongCode(item, false)).filter(Boolean);
    result[field] = items.filter((item, index) => items.lastIndexOf(item) === index);
  }
  return parseContinuationPacket(JSON.stringify(result));
}
