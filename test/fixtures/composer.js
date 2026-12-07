// Small DOM fixture: pure SVG controls plus real semantic toggles, no test IDs.
export function composerFixture(editor, { disabled = () => false, click = () => {}, ambiguous = false, missing = false, stop = false, named = false, roundedStop = false } = {}) {
  const rect = (left, top, width = 32, height = 32) => ({ left, top, width, height, right: left + width, bottom: top + height });
  const icon = (square = false) => ({ tagName: square && !roundedStop ? "rect" : "path", getAttribute: key => key === "d" ? (roundedStop ? "M2 0h8c1 0 2 1 2 2v8c0 1-1 2-2 2H2c-1 0-2-1-2-2V2c0-1 1-2 2-2z" : "M12 19V5m-7 7 7-7 7 7") : null, getBBox: () => ({ width: 12, height: 12 }), getTotalLength: () => 46 });
  const button = (left, attrs = {}, square = false) => ({ textContent: "", disabled: false,
    getClientRects: () => [rect(left, 100)], getBoundingClientRect: () => rect(left, 100),
    getAttribute: key => attrs[key] ?? null, hasAttribute: key => key in attrs,
    querySelector: selector => selector === "svg" ? {} : null,
    querySelectorAll: selector => selector === "svg rect,svg path" ? [icon(square)] : [], click });
  const send = button(460, named ? { "aria-label": "发送" } : {}, stop);
  Object.defineProperty(send, "disabled", { get: disabled });
  const controls = [button(8, { "aria-label": "上传附件" }), button(60, { "aria-label": "深度思考", "aria-pressed": "false" }), button(120, { "aria-label": "联网搜索", "aria-pressed": "true" }), button(210, { "aria-label": "语音" })];
  for (const node of controls) node.click = () => { throw new Error("clicked interfering control"); };
  if (ambiguous) controls.push(button(420, named ? { "aria-label": "发送" } : {}));
  if (!missing) controls.push(send);
  const scope = { tagName: "DIV", parentElement: null, getBoundingClientRect: () => rect(0, 0, 500, 140),
    querySelector: () => null, querySelectorAll: selector => selector.startsWith("textarea") ? [editor] : controls };
  editor.getBoundingClientRect = () => rect(10, 10, 480, 75);
  editor.parentElement = scope;
  return { send, controls, scope };
}
