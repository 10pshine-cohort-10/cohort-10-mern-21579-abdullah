import { fireEvent, render, screen } from "@testing-library/react";
import RichTextEditor from "./RichTextEditor";
import {
  createRichTextDocument,
  parseRichTextDocument,
  serializeRichTextDocument,
  type RichTextBlock,
} from "./RichTextContent";

function editorValue(blocks: RichTextBlock[]): string {
  return serializeRichTextDocument({ ...createRichTextDocument(), blocks });
}

function selectText(start: Text, end: Text, endOffset = end.length) {
  const range = document.createRange();
  range.setStart(start, 0);
  range.setEnd(end, endOffset);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
}

describe("RichTextEditor", () => {
  it("does not mark an untouched legacy note as changed on blur", () => {
    const onChange = jest.fn();
    render(<RichTextEditor value="hello" onChange={onChange} />);

    fireEvent.blur(screen.getByRole("textbox", { name: "Note" }));

    expect(onChange).not.toHaveBeenCalled();
  });

  it("adds an inline mark at a caret without inserting a line break", () => {
    const onChange = jest.fn();
    const content = editorValue([
      { type: "paragraph", runs: [{ text: "ab" }] },
    ]);
    render(<RichTextEditor value={content} onChange={onChange} />);

    const editor = screen.getByRole("textbox", { name: "Note" });
    const textNode = editor.querySelector("p")?.firstChild as Text;
    const range = document.createRange();
    range.setStart(textNode, 1);
    range.collapse(true);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);

    fireEvent.click(screen.getByRole("button", { name: "Bold" }));

    expect(editor.textContent?.replace(/\u200B/g, "")).toBe("ab");
    expect(editor.querySelector("br")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("preserves paragraph boundaries when formatting selected text", () => {
    const onChange = jest.fn();
    const content = editorValue([
      { type: "paragraph", runs: [{ text: "First paragraph" }] },
      { type: "paragraph", runs: [{ text: "Second paragraph" }] },
    ]);
    render(<RichTextEditor value={content} onChange={onChange} />);

    const editor = screen.getByRole("textbox", { name: "Note" });
    const textNodes = Array.from(editor.querySelectorAll("p")).map(
      (paragraph) => paragraph.firstChild as Text,
    );
    selectText(textNodes[0], textNodes[1]);

    fireEvent.click(screen.getByRole("button", { name: "Bold" }));

    const savedDocument = parseRichTextDocument(onChange.mock.calls[0][0]);
    expect(savedDocument?.blocks).toMatchObject([
      {
        type: "paragraph",
        runs: [{ text: "First paragraph", bold: true }],
      },
      {
        type: "paragraph",
        runs: [{ text: "Second paragraph", bold: true }],
      },
    ]);
  });

  it("keeps inline marks when turning multiple paragraphs into a list", () => {
    const onChange = jest.fn();
    const content = editorValue([
      {
        type: "paragraph",
        runs: [{ text: "First item", bold: true }],
      },
      {
        type: "paragraph",
        runs: [{ text: "Second item", italic: true }],
      },
    ]);
    render(<RichTextEditor value={content} onChange={onChange} />);

    const editor = screen.getByRole("textbox", { name: "Note" });
    const textNodes = Array.from(editor.querySelectorAll("p")).map(
      (paragraph) => paragraph.firstChild as Text,
    );
    selectText(textNodes[0], textNodes[1]);

    fireEvent.click(screen.getByRole("button", { name: "Bullet list" }));

    const savedDocument = parseRichTextDocument(onChange.mock.calls[0][0]);
    expect(savedDocument?.blocks).toMatchObject([
      {
        type: "list-item",
        listType: "bullets",
        runs: [{ text: "First item", bold: true }],
      },
      {
        type: "list-item",
        listType: "bullets",
        runs: [{ text: "Second item", italic: true }],
      },
    ]);
  });
});
