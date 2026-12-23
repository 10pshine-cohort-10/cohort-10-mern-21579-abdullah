import { render, screen } from "@testing-library/react";
import MarkdownContent from "./MarkdownContent";
import RichTextContent, {
  documentFromLegacyMarkdown,
  parseRichTextDocument,
  richTextDocumentFromHtml,
  richTextDocumentToHtml,
  richTextDocumentToPlainText,
  serializeRichTextDocument,
} from "./RichTextContent";

describe("rich-text conversion", () => {
  it("preserves unmatched Markdown delimiters as literal text", () => {
    const legacyText = "A lone * and ** and _ and ` stay visible";
    const document = documentFromLegacyMarkdown(legacyText);

    expect(document.blocks[0].runs).toEqual([{ text: legacyText }]);
    expect(richTextDocumentToPlainText(legacyText)).toBe(legacyText);

    render(<MarkdownContent value={legacyText} />);
    expect(screen.getByText(legacyText)).toBeInTheDocument();
  });

  it("keeps legacy heading levels when converting and saving a note", () => {
    const document = documentFromLegacyMarkdown(
      "# First level\n## Second level\n### Third level",
    );
    const savedDocument = richTextDocumentFromHtml(
      richTextDocumentToHtml(document),
      18,
      "left",
    );

    expect(savedDocument.blocks).toEqual([
      { type: "heading", level: 1, runs: [{ text: "First level" }] },
      { type: "heading", level: 2, runs: [{ text: "Second level" }] },
      { type: "heading", level: 3, runs: [{ text: "Third level" }] },
    ]);

    render(<RichTextContent value={serializeRichTextDocument(savedDocument)} />);
    expect(screen.getByRole("heading", { level: 2, name: "First level" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Second level" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "Third level" })).toBeInTheDocument();
  });

  it("preserves root-level whitespace and inline line breaks", () => {
    const pastedText = "  first line\nsecond line  ";
    const richDocument = richTextDocumentFromHtml(pastedText, 18, "left");
    const serialized = serializeRichTextDocument(richDocument);

    expect(parseRichTextDocument(serialized)?.blocks).toMatchObject([
      { type: "paragraph", runs: [{ text: pastedText }] },
    ]);

    const { container } = render(<RichTextContent value={serialized} />);
    expect(container.querySelector(".rich-text-content br")).not.toBeNull();
    expect(container.querySelector(".rich-text-content")?.innerHTML).toContain(
      "  first line<br",
    );
  });

  it("keeps paragraph boundaries and inline marks when parsing formatted blocks", () => {
    const document = richTextDocumentFromHtml(
      "<p><strong>First paragraph</strong></p><p><em>Second paragraph</em></p>",
      18,
      "left",
    );

    expect(document.blocks).toEqual([
      { type: "paragraph", runs: [{ text: "First paragraph", bold: true }] },
      { type: "paragraph", runs: [{ text: "Second paragraph", italic: true }] },
    ]);
  });

  it("searches visible rich-text runs without matching document metadata", () => {
    const content = JSON.stringify({
      format: "notes-rich-text",
      version: 1,
      fontSize: 24,
      alignment: "center",
      blocks: [
        {
          type: "paragraph",
          runs: [{ text: "hello ", bold: true }, { text: "world" }],
        },
      ],
    });

    expect(richTextDocumentToPlainText(content)).toBe("hello world");
    expect(richTextDocumentToPlainText(content)).not.toContain("fontSize");
  });
});
