const AUTOMATION = /^【SpecsRelay\s+(?:整理|修复|本地(?:文件|上下文)?(?:回传|回发)?)[^】]*】/;
export const AUTOMATION_PLACEHOLDER = "[已省略 SpecsRelay 自动整理及本地资料回传]";
const body = item => Array.isArray(item?.content)
  ? item.content.filter(block => block?.type === "text").map(block => block.text || "").join("\n")
  : String(item?.content || "");

/** Use structured turn boundaries before flattening: file text can contain fake headers. */
export function filterOrganizerMessages(messages) {
  let skipAssistant = false;
  return messages.filter(item => {
    if (item.role === "user" && AUTOMATION.test(body(item).trimStart())) { skipAssistant = true; return false; }
    if (skipAssistant && item.role === "assistant") { skipAssistant = false; return false; }
    if (item.role === "user") skipAssistant = false;
    return true;
  });
}

/** Legacy text has no trustworthy turn boundaries after a file-return marker.
 * Fail closed on the remaining tail; a fresh structured capture retains later user turns. */
export function filterOrganizerTranscript(text) {
  const lines = String(text || "").split("\n");
  const index = lines.findIndex(line => AUTOMATION.test(line.trimStart()));
  if (index < 0) return String(text || "");
  let end = index;
  while (end > 0 && !lines[end - 1].trim()) end--;
  if (end > 0 && /^(?:## (?:User|Assistant) · Turn \d+|\[(?:user|assistant)\])$/.test(lines[end - 1])) end--;
  return [...lines.slice(0, end), AUTOMATION_PLACEHOLDER].join("\n");
}

export function filterOrganizerCapture(capture) {
  if (!Array.isArray(capture.messages)) return { ...capture, transcript: filterOrganizerTranscript(capture.transcript) };
  const messages = filterOrganizerMessages(capture.messages);
  return { ...capture, messages, messageCount: messages.length,
    transcript: messages.map((item, index) => `## ${item.role === "assistant" ? "Assistant" : "User"} · Turn ${Math.floor(index / 2) + 1}\n${filterOrganizerTranscript(body(item)).trim()}`).join("\n\n") || AUTOMATION_PLACEHOLDER };
}
