import { variableTextParts } from "./message-variables";

export type TextSelection = { start: number; end: number };

// Browser-created div/br paragraphs are normalized to the same newlines as the
// stored message. Chip labels never replace their underlying placeholder.
export function variableEditorText(root: Node): string {
  if (root.nodeType === 3) return root.textContent || "";
  if (root instanceof HTMLElement && root.dataset.variableToken)
    return root.dataset.variableToken;
  if (root.nodeName === "BR") return "\n";
  if (
    root instanceof HTMLElement &&
    root.getAttribute("role") === "textbox" &&
    root.childNodes.length === 1 &&
    root.firstChild?.nodeName === "BR"
  )
    return "";
  let text = "";
  const children = [...root.childNodes];
  children.forEach((child, index) => {
    const block = child.nodeName === "DIV" || child.nodeName === "P";
    if (block && index > 0 && !text.endsWith("\n")) text += "\n";
    // A lone br in an empty paragraph is a browser caret placeholder.
    text +=
      block &&
      child.childNodes.length === 1 &&
      child.firstChild?.nodeName === "BR"
        ? ""
        : variableEditorText(child);
    if (block && index < children.length - 1 && !text.endsWith("\n"))
      text += "\n";
  });
  return text;
}

export function editorSelection(root: HTMLElement): TextSelection | null {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (
    !root.contains(range.startContainer) ||
    !root.contains(range.endContainer)
  )
    return null;
  const before = document.createRange();
  before.selectNodeContents(root);
  before.setEnd(range.startContainer, range.startOffset);
  const start = variableEditorText(before.cloneContents()).length;
  before.setEnd(range.endContainer, range.endOffset);
  return { start, end: variableEditorText(before.cloneContents()).length };
}

export function writeVariableEditor(root: HTMLElement, text: string) {
  const fragment = document.createDocumentFragment();
  for (const part of variableTextParts(text)) {
    if (part.type === "text")
      fragment.append(document.createTextNode(part.text));
    else {
      const chip = document.createElement("span");
      chip.className = "variable-chip";
      chip.dataset.variableToken = part.text;
      chip.contentEditable = "false";
      chip.dir = "ltr";
      chip.title = part.text;
      chip.translate = false;
      chip.setAttribute("aria-label", `${part.label} variable`);
      chip.textContent = part.label;
      fragment.append(chip);
    }
  }
  // A real text node also gives an empty editor a stable caret destination.
  fragment.append(document.createTextNode(""));
  root.replaceChildren(fragment);
}

export function setEditorSelection(
  root: HTMLElement,
  { start, end }: TextSelection,
) {
  function point(offset: number): { node: Node; offset: number } {
    let consumed = 0;
    for (const [index, child] of [...root.childNodes].entries()) {
      const length = variableEditorText(child).length;
      if (offset <= consumed + length) {
        if (child.nodeType === 3)
          return { node: child, offset: Math.max(0, offset - consumed) };
        // Tokens are indivisible; restore selection on the closest outer edge.
        return {
          node: root,
          offset: index + (offset - consumed >= length / 2 ? 1 : 0),
        };
      }
      consumed += length;
    }
    return { node: root, offset: root.childNodes.length };
  }
  const from = point(start),
    to = point(end),
    range = document.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export function editorChipsMatch(root: HTMLElement, text: string) {
  if (
    [...root.children].some(
      (child) =>
        !(child instanceof HTMLElement) || !child.dataset.variableToken,
    )
  )
    return false;
  const expected = variableTextParts(text)
    .filter((part) => part.type === "variable")
    .map((part) => part.text);
  const actual = [
    ...root.querySelectorAll<HTMLElement>("[data-variable-token]"),
  ].map((element) => element.dataset.variableToken);
  return (
    expected.length === actual.length &&
    expected.every((token, i) => token === actual[i])
  );
}
