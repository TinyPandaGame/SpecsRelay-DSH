/** Serialized into both desktop guests; keep this function self-contained. */
export function inspectDeepSeekComposer(document) {
  const editor = document.querySelector("textarea[placeholder*='DeepSeek']")
    || document.querySelector("textarea") || document.querySelector("[contenteditable='true']");
  if (!editor) return { editor: null, control: null, kind: "unknown", ready: false };
  const visible = node => node.getClientRects().length > 0;
  const label = node => [node.getAttribute("aria-label"), node.getAttribute("title"), node.textContent].filter(Boolean).join(" ").trim();
  const enabled = node => !node.disabled && !["aria-disabled", "data-disabled"].some(key => node.getAttribute(key) === "true");
  const excluded = node => /附件|上传|深度思考|联网|搜索|语音|attach|upload|think|search|voice|microphone/i.test(label(node))
    || node.hasAttribute("aria-pressed") || node.getAttribute("role") === "switch"
    || node.getAttribute("aria-haspopup") != null || Boolean(node.querySelector("input[type='file']"));
  const square = node => [...node.querySelectorAll("svg rect,svg path")].some(shape => {
    // Stop icons are a filled square, sometimes expressed as a closed SVG path.
    if (shape.getAttribute("fill") === "none") return false;
    const d = shape.getAttribute("d") || "";
    const rect = shape.tagName.toLowerCase() === "rect";
    if (!rect && !/z\s*$/i.test(d)) return false;
    try {
      const box = shape.getBBox();
      if (box.width <= 0 || Math.abs(box.width - box.height) >= 1) return false;
      if (rect) return true;
      // Rounded stop squares use curves. Their perimeter remains near four sides;
      // a circular voice icon is shorter and must not be mistaken for a stop square.
      const perimeter = shape.getTotalLength();
      return perimeter >= box.width * 3.5 && perimeter <= box.width * 4.1;
    } catch { return false; }
  });
  let scope = editor.parentElement;
  for (let depth = 0; depth < 6 && scope && !["BODY", "HTML"].includes(scope.tagName); depth++, scope = scope.parentElement) {
    // Never widen into the message list or another composer.
    if (scope.querySelector("[data-virtual-list-item-key]") || scope.querySelectorAll("textarea,[contenteditable='true']").length > 1) break;
    const all = [...scope.querySelectorAll("button,[role='button'],[role='switch']")].filter(visible);
    if (!all.length) continue;
    const candidates = all.filter(node => !excluded(node));
    const named = candidates.filter(node => /^(?:发送(?:消息)?|send(?: message)?|停止(?:生成|回复)?|stop(?: generating| generation)?|中断生成)$/i.test(label(node)) || node.getAttribute("type") === "submit");
    let choices = named;
    if (!choices.length) {
      const box = scope.getBoundingClientRect(), input = editor.getBoundingClientRect();
      choices = candidates.filter(node => {
        if (!node.querySelector("svg")) return false;
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.left >= box.left + box.width * 0.75 &&
          rect.bottom >= input.bottom - 8 && rect.right <= box.right + 2 && rect.bottom <= box.bottom + 2;
      });
      // Structural fallback must also be the last clickable control in this composer.
      if (choices.length === 1 && choices[0] !== all.at(-1)) choices = [];
    }
    if (choices.length > 1) throw new Error("DeepSeek 发送按钮存在多个候选，已停止操作。");
    if (!choices.length) continue;
    const control = choices[0];
    const kind = /停止|stop|中断/i.test(label(control)) || square(control) ? "stop" : "send";
    return { editor, control, kind, ready: kind === "send" && enabled(control) };
  }
  return { editor, control: null, kind: "unknown", ready: false };
}
