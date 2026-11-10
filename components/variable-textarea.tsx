"use client";
import {
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
} from "react";
import {
  limitVariableText,
  messageVariables,
  variableTextParts,
} from "@/lib/message-variables";
import {
  editorChipsMatch,
  editorSelection,
  setEditorSelection,
  variableEditorText,
  writeVariableEditor,
  type TextSelection,
} from "@/lib/variable-editor-dom";

export default function VariableTextarea({
  id,
  label,
  value,
  onChange,
  maxLength = 1000,
  rows = 4,
  disabled = false,
  bubble = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  rows?: number;
  disabled?: boolean;
  bubble?: boolean;
}) {
  const field = useRef<HTMLDivElement>(null);
  const selection = useRef<TextSelection>({
    start: value.length,
    end: value.length,
  });
  const composing = useRef(false);
  const current = useRef(value);
  const history = useRef<{ past: string[]; future: string[] }>({
    past: [],
    future: [],
  });
  const previousId = useRef(id);
  const [open, setOpen] = useState(false),
    [search, setSearch] = useState(""),
    [notice, setNotice] = useState("");

  useLayoutEffect(() => {
    const root = field.current;
    if (!root || composing.current) return;
    const changedField = previousId.current !== id;
    if (changedField || current.current !== value) {
      // Toolbar undo/redo and switching nodes are external document edits.
      history.current = { past: [], future: [] };
      current.current = value;
      selection.current = { start: value.length, end: value.length };
      previousId.current = id;
    }
    if (variableEditorText(root) !== value || !editorChipsMatch(root, value)) {
      const active = document.activeElement === root;
      const caret = changedField
        ? selection.current
        : editorSelection(root) || selection.current;
      writeVariableEditor(root, value);
      if (active) setEditorSelection(root, caret);
    }
  }, [value, id]);

  function remember() {
    const saved = field.current && editorSelection(field.current);
    if (saved) selection.current = saved;
    return saved || selection.current;
  }
  function display(next: string, caret: TextSelection, force = false) {
    const root = field.current;
    if (!root) return;
    if (
      force ||
      variableEditorText(root) !== next ||
      !editorChipsMatch(root, next)
    ) {
      writeVariableEditor(root, next);
      setEditorSelection(root, caret);
    }
    selection.current = caret;
  }
  function commit(next: string, caret: TextSelection, force = false) {
    if (disabled) return;
    const limited = limitVariableText(next, maxLength);
    if (limited.length < next.length)
      setNotice(`This message is limited to ${maxLength} characters.`);
    else setNotice("");
    if (limited !== current.current) {
      history.current = {
        past: [...history.current.past.slice(-99), current.current],
        future: [],
      };
      current.current = limited;
      onChange(limited);
    }
    display(
      limited,
      {
        start: Math.min(caret.start, limited.length),
        end: Math.min(caret.end, limited.length),
      },
      force,
    );
  }
  function replaceSelection(text: string) {
    if (disabled || !field.current) return;
    const { start, end } = remember();
    const previous = current.current;
    const available = maxLength - (previous.length - (end - start));
    const inserted = limitVariableText(text, Math.max(0, available));
    field.current.focus();
    commit(
      previous.slice(0, start) + inserted + previous.slice(end),
      { start: start + inserted.length, end: start + inserted.length },
      true,
    );
    if (inserted.length < text.length)
      setNotice(`This message is limited to ${maxLength} characters.`);
  }
  function travel(direction: "undo" | "redo") {
    if (disabled) return;
    const source =
      direction === "undo" ? history.current.past : history.current.future;
    if (!source.length) return;
    const next = source.at(-1)!;
    history.current =
      direction === "undo"
        ? {
            past: source.slice(0, -1),
            future: [...history.current.future, current.current],
          }
        : {
            past: [...history.current.past, current.current],
            future: source.slice(0, -1),
          };
    current.current = next;
    onChange(next);
    display(next, { start: next.length, end: next.length }, true);
  }
  function deleteChip(backwards: boolean) {
    const caret = remember();
    if (caret.start !== caret.end) return false;
    const token = variableTextParts(current.current).find(
      (part) =>
        part.type === "variable" &&
        (backwards ? part.end === caret.start : part.start === caret.start),
    );
    if (!token) return false;
    commit(
      current.current.slice(0, token.start) + current.current.slice(token.end),
      { start: token.start, end: token.start },
      true,
    );
    return true;
  }
  function beforeInput(event: FormEvent<HTMLDivElement>) {
    if (disabled) {
      event.preventDefault();
      return;
    }
    const input = event.nativeEvent as InputEvent;
    if (composing.current || input.isComposing) return;
    if (
      input.inputType === "insertParagraph" ||
      input.inputType === "insertLineBreak"
    ) {
      event.preventDefault();
      replaceSelection("\n");
    } else if (
      input.inputType === "historyUndo" ||
      input.inputType === "historyRedo"
    ) {
      event.preventDefault();
      travel(input.inputType === "historyUndo" ? "undo" : "redo");
    } else if (
      (input.inputType === "deleteContentBackward" ||
        input.inputType === "deleteContentForward") &&
      deleteChip(input.inputType === "deleteContentBackward")
    )
      event.preventDefault();
  }
  function copy(event: ClipboardEvent<HTMLDivElement>, cut = false) {
    const caret = remember();
    if (caret.start === caret.end) return;
    event.preventDefault();
    event.clipboardData.setData(
      "text/plain",
      current.current.slice(caret.start, caret.end),
    );
    if (cut && !disabled) replaceSelection("");
  }
  const matches = messageVariables.filter((variable) =>
    variable.label.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <div className={`variable-field ${bubble ? "message-text-bubble" : ""}`}>
      <label id={`${id}-label`} className="field-label" htmlFor={id}>
        {label}
      </label>
      <div
        ref={field}
        id={id}
        role="textbox"
        aria-labelledby={`${id}-label`}
        aria-multiline="true"
        aria-disabled={disabled}
        aria-describedby={notice ? `${id}-notice` : undefined}
        contentEditable={!disabled}
        suppressContentEditableWarning
        className="variable-text-editor"
        data-value={value}
        dir="auto"
        style={bubble ? undefined : { minHeight: `${rows * 1.8 + 1.5}em` }}
        onBeforeInput={beforeInput}
        onInput={() => {
          if (!composing.current && field.current) {
            const caret = remember();
            commit(variableEditorText(field.current), caret);
          }
        }}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
          if (field.current)
            commit(variableEditorText(field.current), remember());
        }}
        onSelect={remember}
        onKeyUp={remember}
        onMouseUp={remember}
        onTouchEnd={remember}
        onBlur={remember}
        onKeyDown={(event) => {
          if (disabled) {
            event.preventDefault();
            return;
          }
          if (
            (event.ctrlKey || event.metaKey) &&
            !event.altKey &&
            ["z", "y"].includes(event.key.toLowerCase())
          ) {
            event.preventDefault();
            event.stopPropagation();
            travel(
              event.shiftKey || event.key.toLowerCase() === "y"
                ? "redo"
                : "undo",
            );
          } else if (
            !composing.current &&
            (event.key === "Backspace" || event.key === "Delete") &&
            deleteChip(event.key === "Backspace")
          )
            event.preventDefault();
          else if (event.key === "Enter" && !composing.current) {
            event.preventDefault();
            replaceSelection("\n");
          }
        }}
        onPaste={(event) => {
          event.preventDefault();
          replaceSelection(event.clipboardData.getData("text/plain"));
        }}
        onCopy={(event) => copy(event)}
        onCut={(event) => copy(event, true)}
        onDrop={(event) => {
          event.preventDefault();
          replaceSelection(event.dataTransfer.getData("text/plain"));
        }}
      />
      <div className="variable-tools">
        <span>
          {value.length}/{maxLength}
        </span>
        <button
          type="button"
          className="variable-trigger"
          aria-label={`Insert variable into ${label}`}
          aria-expanded={open}
          disabled={disabled}
          onPointerDown={remember}
          onClick={() => setOpen(!open)}
        >
          <span aria-hidden="true">{"{ }"}</span> Insert variable
        </button>
      </div>
      {notice && (
        <p id={`${id}-notice`} role="status" className="field-hint">
          {notice}
        </p>
      )}
      {open && (
        <div className="variable-picker">
          <div className="row-actions">
            <input
              aria-label="Search variables"
              placeholder="Search contact fields"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <button
              type="button"
              className="text-button"
              onClick={() => setOpen(false)}
            >
              Close
            </button>
          </div>
          <div className="variable-options">
            {matches.map((variable) => (
              <button
                key={variable.key}
                type="button"
                disabled={disabled}
                onClick={() => {
                  replaceSelection(`{{${variable.key}}}`);
                  setOpen(false);
                  setSearch("");
                }}
              >
                <span>{variable.label}</span>
                <small>{`{{${variable.key}}}`}</small>
              </button>
            ))}
            {!matches.length && (
              <p className="field-hint">No matching variables.</p>
            )}
          </div>
          <p className="field-hint">
            Missing first names use your fallback. Other missing fields are left
            empty.
          </p>
        </div>
      )}
    </div>
  );
}
