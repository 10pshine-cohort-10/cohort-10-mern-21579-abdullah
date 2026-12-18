import { useRef } from "react";
import MarkdownContent from "./MarkdownContent";

type RichTextEditorProps = {
  value: string;
  onChange: (value: string) => void;
};

export default function RichTextEditor({
  value,
  onChange,
}: RichTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function wrapSelection(marker: string) {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selectedText = value.slice(start, end) || "text";
    const nextValue =
      value.slice(0, start) + marker + selectedText + marker + value.slice(end);

    onChange(nextValue);
  }

  function addListMarker() {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    onChange(`${value.slice(0, lineStart)}- ${value.slice(lineStart)}`);
  }

  return (
    <div className="editor-section">
      <label htmlFor="note-content">Note</label>
      <div className="editor-toolbar" aria-label="Text formatting">
        <button
          className="button-secondary"
          type="button"
          onClick={() => wrapSelection("**")}
        >
          Bold
        </button>
        <button
          className="button-secondary"
          type="button"
          onClick={() => wrapSelection("*")}
        >
          Italic
        </button>
        <button
          className="button-secondary"
          type="button"
          onClick={addListMarker}
        >
          Bullet list
        </button>
      </div>
      <textarea
        ref={textareaRef}
        id="note-content"
        rows={7}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Write something..."
      />
      <p className="editor-help">Formatting uses simple Markdown.</p>
      <div className="editor-preview">
        <h3>Preview</h3>
        <MarkdownContent value={value} />
      </div>
    </div>
  );
}
