import { useEffect, useRef, useState } from "react";
import RichTextContent, {
  documentFromLegacyMarkdown,
  isRichTextDocumentEmpty,
  parseRichTextDocument,
  richTextDocumentFromHtml,
  richTextDocumentToHtml,
  serializeRichTextDocument,
  type TextAlignment,
} from "./RichTextContent";

type RichTextEditorProps = {
  value: string;
  onChange: (value: string) => void;
};

const fontSizes = [14, 16, 18, 20, 24, 28];

export default function RichTextEditor({
  value,
  onChange,
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastValueRef = useRef<string | null>(null);
  const [fontSize, setFontSize] = useState(18);
  const [alignment, setAlignment] = useState<TextAlignment>("left");

  useEffect(() => {
    if (lastValueRef.current === value) return;

    const savedDocument = parseRichTextDocument(value);
    const document = savedDocument ?? documentFromLegacyMarkdown(value);
    const editor = editorRef.current;

    if (editor) editor.innerHTML = richTextDocumentToHtml(document);
    setFontSize(document.fontSize);
    setAlignment(document.alignment);
    lastValueRef.current = value;
  }, [value]);

  function saveEditor(
    nextFontSize = fontSize,
    nextAlignment = alignment,
  ) {
    const editor = editorRef.current;
    if (!editor) return;

    const document = richTextDocumentFromHtml(
      editor.innerHTML,
      nextFontSize,
      nextAlignment,
    );
    const nextValue = serializeRichTextDocument(document);
    lastValueRef.current = nextValue;
    onChange(nextValue);
  }

  function getEditorRange() {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection) return null;

    if (selection.rangeCount > 0) {
      const currentRange = selection.getRangeAt(0);
      if (editor.contains(currentRange.commonAncestorContainer)) {
        return { editor, selection, range: currentRange };
      }
    }

    editor.focus();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
    return { editor, selection, range };
  }

  function applyInlineFormat(tagName: "strong" | "em" | "u") {
    const current = getEditorRange();
    if (!current) return;

    const wrapper = document.createElement(tagName);
    if (current.range.collapsed) {
      const lineBreak = document.createElement("br");
      wrapper.append(lineBreak);
      current.range.insertNode(wrapper);
      current.range.setStart(wrapper, 0);
      current.range.collapse(true);
    } else {
      wrapper.append(current.range.extractContents());
      current.range.insertNode(wrapper);
      current.range.selectNodeContents(wrapper);
    }

    current.selection.removeAllRanges();
    current.selection.addRange(current.range);
    saveEditor();
    current.editor.focus();
  }

  function addBulletList() {
    const current = getEditorRange();
    if (!current) return;

    const selectedText = current.selection.toString();
    const items = selectedText ? selectedText.split("\n") : [""];
    const list = document.createElement("ul");
    for (const item of items) {
      const listItem = document.createElement("li");
      if (item) listItem.textContent = item;
      else listItem.append(document.createElement("br"));
      list.append(listItem);
    }

    current.range.deleteContents();
    current.range.insertNode(list);
    const lastItem = list.lastElementChild;
    if (lastItem) {
      current.range.selectNodeContents(lastItem);
      current.range.collapse(false);
    }
    current.selection.removeAllRanges();
    current.selection.addRange(current.range);
    saveEditor();
    current.editor.focus();
  }

  function insertPlainText(event: React.ClipboardEvent<HTMLDivElement>) {
    event.preventDefault();
    const current = getEditorRange();
    if (!current) return;

    const pastedText = event.clipboardData.getData("text/plain");
    const textNode = document.createTextNode(pastedText);
    current.range.deleteContents();
    current.range.insertNode(textNode);
    current.range.setStartAfter(textNode);
    current.range.collapse(true);
    current.selection.removeAllRanges();
    current.selection.addRange(current.range);
    saveEditor();
  }

  function changeFontSize(nextFontSize: number) {
    setFontSize(nextFontSize);
    saveEditor(nextFontSize, alignment);
  }

  function changeAlignment(nextAlignment: TextAlignment) {
    setAlignment(nextAlignment);
    saveEditor(fontSize, nextAlignment);
  }

  const currentDocument =
    parseRichTextDocument(value) ?? documentFromLegacyMarkdown(value);
  const isEmpty = isRichTextDocumentEmpty(currentDocument);

  return (
    <div className="editor-section">
      <span className="visually-hidden" id="note-content-label">
        Note
      </span>

      <div className="editor-toolbar" role="toolbar" aria-label="Text formatting">
        <select
          aria-label="Font size"
          value={fontSize}
          onChange={(event) => changeFontSize(Number(event.target.value))}
        >
          {fontSizes.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>

        <button
          className="format-button"
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyInlineFormat("strong")}
          aria-label="Bold"
          title="Bold"
        >
          <strong>B</strong>
        </button>
        <button
          className="format-button"
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyInlineFormat("em")}
          aria-label="Italic"
          title="Italic"
        >
          <em>I</em>
        </button>
        <button
          className="format-button"
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => applyInlineFormat("u")}
          aria-label="Underline"
          title="Underline"
        >
          <u>U</u>
        </button>
        <button
          className="format-button format-list-button"
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={addBulletList}
          aria-label="Bullet list"
          title="Bullet list"
        >
          • List
        </button>

        <span className="toolbar-spacer" aria-hidden="true" />
        <div className="alignment-controls" aria-label="Text alignment">
          {(["left", "center", "right"] as const).map((value) => (
            <button
              className="format-button alignment-button"
              type="button"
              key={value}
              onClick={() => changeAlignment(value)}
              aria-label={`Align ${value}`}
              aria-pressed={alignment === value}
              title={`Align ${value}`}
            >
              {value === "left" ? "Left" : value === "center" ? "Center" : "Right"}
            </button>
          ))}
        </div>
        <span className="toolbar-zoom">100%</span>
      </div>

      <div className="editor-canvas">
        <div
          ref={editorRef}
          className="rich-text-input"
          contentEditable
          role="textbox"
          aria-label="Note"
          aria-multiline="true"
          aria-labelledby="note-content-label"
          suppressContentEditableWarning
          onInput={() => saveEditor()}
          onBlur={() => saveEditor()}
          onPaste={insertPlainText}
          style={{ fontSize: `${fontSize}px`, textAlign: alignment }}
        />
        {isEmpty && (
          <div className="editor-empty-state" aria-hidden="true">
            <h3>Start with Your First Note</h3>
            <p>Write down something you want to remember.</p>
          </div>
        )}
      </div>

      <p className="editor-help">Your formatting is saved with the note.</p>
      {!isEmpty && (
        <div className="editor-preview">
          <h3>Preview</h3>
          <RichTextContent value={value} />
        </div>
      )}
    </div>
  );
}
