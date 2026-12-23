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
  const lastLoadedValueRef = useRef<string | null>(null);
  const lastSerializedValueRef = useRef<string | null>(null);
  const [fontSize, setFontSize] = useState(18);
  const [alignment, setAlignment] = useState<TextAlignment>("left");

  useEffect(() => {
    if (lastLoadedValueRef.current === value) return;

    const savedDocument = parseRichTextDocument(value);
    const document = savedDocument ?? documentFromLegacyMarkdown(value);
    const editor = editorRef.current;

    if (editor) editor.innerHTML = richTextDocumentToHtml(document);
    setFontSize(document.fontSize);
    setAlignment(document.alignment);
    lastLoadedValueRef.current = value;
    lastSerializedValueRef.current = serializeRichTextDocument(document);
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
    if (nextValue === lastSerializedValueRef.current) return;

    lastLoadedValueRef.current = nextValue;
    lastSerializedValueRef.current = nextValue;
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

    if (current.range.collapsed) {
      const wrapper = document.createElement(tagName);
      const placeholder = document.createTextNode("\u200B");
      wrapper.append(placeholder);
      current.range.insertNode(wrapper);
      current.range.setStart(placeholder, 1);
      current.range.collapse(true);
    } else {
      const textNodes: Text[] = [];
      const walker = document.createTreeWalker(
        current.editor,
        NodeFilter.SHOW_TEXT,
      );

      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (node.data && current.range.intersectsNode(node)) {
          textNodes.push(node);
        }
      }

      const wrappers: HTMLElement[] = [];
      for (const node of textNodes.reverse()) {
        const startOffset =
          current.range.startContainer === node ? current.range.startOffset : 0;
        const endOffset =
          current.range.endContainer === node
            ? current.range.endOffset
            : node.length;
        if (endOffset <= startOffset) continue;

        if (endOffset < node.length) node.splitText(endOffset);
        const selectedText =
          startOffset > 0 ? node.splitText(startOffset) : node;
        const wrapper = document.createElement(tagName);
        selectedText.parentNode?.replaceChild(wrapper, selectedText);
        wrapper.append(selectedText);
        wrappers.unshift(wrapper);
      }

      if (wrappers.length > 0) {
        current.range.setStartBefore(wrappers[0]);
        current.range.setEndAfter(wrappers[wrappers.length - 1]);
      }
    }

    current.selection.removeAllRanges();
    current.selection.addRange(current.range);
    saveEditor();
    current.editor.focus();
  }

  function addBulletList() {
    const current = getEditorRange();
    if (!current) return;

    const list = document.createElement("ul");
    const selectedBlocks = Array.from(current.editor.children).filter(
      (element) =>
        ["P", "DIV", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6"].includes(
          element.tagName,
        ) && current.range.intersectsNode(element),
    );

    if (selectedBlocks.length > 0) {
      for (const block of selectedBlocks) {
        const item = document.createElement("li");
        while (block.firstChild) item.append(block.firstChild);
        if (item.childNodes.length === 0) item.append(document.createElement("br"));
        list.append(item);
      }

      const firstBlock = selectedBlocks[0];
      firstBlock.replaceWith(list);
      for (const block of selectedBlocks.slice(1)) block.remove();
    } else {
      const item = document.createElement("li");
      if (current.range.collapsed) {
        item.append(document.createElement("br"));
      } else {
        item.append(current.range.extractContents());
      }
      list.append(item);
      current.range.insertNode(list);
    }

    const lastItem = list.lastElementChild;
    if (lastItem) {
      const nextRange = document.createRange();
      nextRange.selectNodeContents(lastItem);
      nextRange.collapse(false);
      current.range.setStart(nextRange.startContainer, nextRange.startOffset);
      current.range.collapse(true);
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

    const pastedText = event.clipboardData
      .getData("text/plain")
      .replace(/\r\n?/g, "\n");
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
