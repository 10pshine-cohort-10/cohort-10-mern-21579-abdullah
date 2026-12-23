import type { ReactNode } from "react";
import MarkdownContent from "./MarkdownContent";

export type TextRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  code?: boolean;
};

export type RichTextBlock =
  | { type: "paragraph"; runs: TextRun[] }
  | { type: "heading"; runs: TextRun[] }
  | { type: "quote"; runs: TextRun[] }
  | { type: "list-item"; listType: "bullets" | "numbers"; runs: TextRun[] };

export type TextAlignment = "left" | "center" | "right";

export type RichTextDocument = {
  format: "notes-rich-text";
  version: 1;
  fontSize: number;
  alignment: TextAlignment;
  blocks: RichTextBlock[];
};

const fontSizes = [14, 16, 18, 20, 24, 28];

export function createRichTextDocument(): RichTextDocument {
  return {
    format: "notes-rich-text",
    version: 1,
    fontSize: 18,
    alignment: "left",
    blocks: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readRuns(value: unknown): TextRun[] | null {
  if (!Array.isArray(value)) return null;

  const runs: TextRun[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.text !== "string") return null;
    runs.push({
      text: item.text,
      bold: item.bold === true,
      italic: item.italic === true,
      underline: item.underline === true,
      code: item.code === true,
    });
  }
  return runs;
}

export function parseRichTextDocument(value: string): RichTextDocument | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }

  if (!isRecord(parsed) || parsed.format !== "notes-rich-text") return null;
  if (parsed.version !== 1 || !Array.isArray(parsed.blocks)) return null;

  const blocks: RichTextBlock[] = [];
  for (const item of parsed.blocks) {
    if (!isRecord(item)) return null;
    const runs = readRuns(item.runs);
    if (!runs) return null;

    if (item.type === "paragraph") blocks.push({ type: "paragraph", runs });
    else if (item.type === "heading") blocks.push({ type: "heading", runs });
    else if (item.type === "quote") blocks.push({ type: "quote", runs });
    else if (
      item.type === "list-item" &&
      (item.listType === "bullets" || item.listType === "numbers")
    ) {
      blocks.push({ type: "list-item", listType: item.listType, runs });
    } else {
      return null;
    }
  }

  const fontSize =
    typeof parsed.fontSize === "number" && fontSizes.includes(parsed.fontSize)
      ? parsed.fontSize
      : 18;
  const alignment: TextAlignment =
    parsed.alignment === "center" || parsed.alignment === "right"
      ? parsed.alignment
      : "left";

  return {
    format: "notes-rich-text",
    version: 1,
    fontSize,
    alignment,
    blocks,
  };
}

export function serializeRichTextDocument(document: RichTextDocument): string {
  return JSON.stringify(document);
}

export function isRichTextDocumentEmpty(document: RichTextDocument): boolean {
  return document.blocks.every((block) =>
    block.runs.every((run) => run.text.trim().length === 0),
  );
}

function markdownRuns(value: string): TextRun[] {
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_|`[^`]+`)/g;
  return value.split(pattern).map((part) => {
    if (
      (part.startsWith("**") && part.endsWith("**")) ||
      (part.startsWith("__") && part.endsWith("__"))
    ) {
      return { text: part.slice(2, -2), bold: true };
    }
    if (
      (part.startsWith("*") && part.endsWith("*")) ||
      (part.startsWith("_") && part.endsWith("_"))
    ) {
      return { text: part.slice(1, -1), italic: true };
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return { text: part.slice(1, -1), code: true };
    }
    return { text: part };
  });
}

export function documentFromLegacyMarkdown(value: string): RichTextDocument {
  const blocks: RichTextBlock[] = [];

  for (const line of value.split("\n")) {
    if (!line.trim()) continue;

    const heading = line.match(/^#{1,3}\s+(.+)$/);
    const quote = line.match(/^>\s?(.*)$/);
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    const numbered = line.match(/^\s*\d+\.\s+(.+)$/);

    if (heading) blocks.push({ type: "heading", runs: markdownRuns(heading[1]) });
    else if (quote) blocks.push({ type: "quote", runs: markdownRuns(quote[1]) });
    else if (bullet) {
      blocks.push({
        type: "list-item",
        listType: "bullets",
        runs: markdownRuns(bullet[1]),
      });
    } else if (numbered) {
      blocks.push({
        type: "list-item",
        listType: "numbers",
        runs: markdownRuns(numbered[1]),
      });
    } else {
      blocks.push({ type: "paragraph", runs: markdownRuns(line) });
    }
  }

  return { ...createRichTextDocument(), blocks };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function runsToHtml(runs: TextRun[]): string {
  return runs
    .map((run) => {
      let text = escapeHtml(run.text).replace(/\n/g, "<br>");
      if (run.code) text = `<code>${text}</code>`;
      if (run.underline) text = `<u>${text}</u>`;
      if (run.italic) text = `<em>${text}</em>`;
      if (run.bold) text = `<strong>${text}</strong>`;
      return text;
    })
    .join("");
}

export function richTextDocumentToHtml(document: RichTextDocument): string {
  const blocks: string[] = [];
  let index = 0;

  while (index < document.blocks.length) {
    const block = document.blocks[index];
    if (block.type === "list-item") {
      const listType = block.listType;
      const items: string[] = [];
      while (index < document.blocks.length) {
        const listItem = document.blocks[index];
        if (listItem.type !== "list-item" || listItem.listType !== listType) break;
        items.push(`<li>${runsToHtml(listItem.runs) || "<br>"}</li>`);
        index += 1;
      }
      const tag = listType === "numbers" ? "ol" : "ul";
      blocks.push(`<${tag}>${items.join("")}</${tag}>`);
      continue;
    }

    const tag =
      block.type === "heading"
        ? "h2"
        : block.type === "quote"
          ? "blockquote"
          : "p";
    blocks.push(`<${tag}>${runsToHtml(block.runs) || "<br>"}</${tag}>`);
    index += 1;
  }

  return blocks.join("") || "<p><br></p>";
}

function nodeRuns(node: Node, marks: Omit<TextRun, "text"> = {}): TextRun[] {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ? [{ text: node.textContent, ...marks }] : [];
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return [];

  const element = node as Element;
  if (element.tagName === "BR") return [{ text: "\n", ...marks }];

  const nextMarks = { ...marks };
  if (element.tagName === "B" || element.tagName === "STRONG") nextMarks.bold = true;
  if (element.tagName === "I" || element.tagName === "EM") nextMarks.italic = true;
  if (element.tagName === "U") nextMarks.underline = true;
  if (element.tagName === "CODE") nextMarks.code = true;

  return Array.from(element.childNodes).flatMap((child) => nodeRuns(child, nextMarks));
}

export function richTextDocumentFromHtml(
  html: string,
  fontSize: number,
  alignment: TextAlignment,
): RichTextDocument {
  const body = new DOMParser().parseFromString(html, "text/html").body;
  const blocks: RichTextBlock[] = [];

  for (const node of Array.from(body.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.trim();
      if (text) blocks.push({ type: "paragraph", runs: [{ text }] });
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;

    const element = node as Element;
    const tag = element.tagName;
    if (tag === "UL" || tag === "OL") {
      const listType = tag === "OL" ? "numbers" : "bullets";
      for (const item of Array.from(element.children)) {
        if (item.tagName === "LI") {
          blocks.push({
            type: "list-item",
            listType,
            runs: nodeRuns(item),
          });
        }
      }
    } else if (/^H[1-6]$/.test(tag)) {
      blocks.push({ type: "heading", runs: nodeRuns(element) });
    } else if (tag === "BLOCKQUOTE") {
      blocks.push({ type: "quote", runs: nodeRuns(element) });
    } else {
      blocks.push({ type: "paragraph", runs: nodeRuns(element) });
    }
  }

  return {
    format: "notes-rich-text",
    version: 1,
    fontSize: fontSizes.includes(fontSize) ? fontSize : 18,
    alignment,
    blocks,
  };
}

function renderRuns(runs: TextRun[], prefix: string): ReactNode[] {
  return runs.map((run, index) => {
    let content: ReactNode = run.text;
    if (run.code) content = <code>{content}</code>;
    if (run.underline) content = <u>{content}</u>;
    if (run.italic) content = <em>{content}</em>;
    if (run.bold) content = <strong>{content}</strong>;
    return <span key={`${prefix}-${index}`}>{content}</span>;
  });
}

function renderBlocks(blocks: RichTextBlock[]): ReactNode[] {
  const rendered: ReactNode[] = [];
  let index = 0;

  while (index < blocks.length) {
    const block = blocks[index];
    if (block.type === "list-item") {
      const listType = block.listType;
      const items: ReactNode[] = [];
      while (index < blocks.length) {
        const item = blocks[index];
        if (item.type !== "list-item" || item.listType !== listType) break;
        items.push(<li key={`list-item-${index}`}>{renderRuns(item.runs, `run-${index}`)}</li>);
        index += 1;
      }
      rendered.push(
        listType === "numbers" ? (
          <ol key={`list-${index}`}>{items}</ol>
        ) : (
          <ul key={`list-${index}`}>{items}</ul>
        ),
      );
      continue;
    }

    const content = renderRuns(block.runs, `run-${index}`);
    if (block.type === "heading") rendered.push(<h2 key={`block-${index}`}>{content}</h2>);
    else if (block.type === "quote") {
      rendered.push(<blockquote key={`block-${index}`}>{content}</blockquote>);
    } else {
      rendered.push(<p key={`block-${index}`}>{content}</p>);
    }
    index += 1;
  }

  return rendered;
}

export default function RichTextContent({ value }: { value: string }) {
  const document = parseRichTextDocument(value);
  if (!document) return <MarkdownContent value={value} />;

  return (
    <div
      className="rich-text-content rich-note-content"
      style={{ fontSize: `${document.fontSize}px`, textAlign: document.alignment }}
    >
      {renderBlocks(document.blocks)}
    </div>
  );
}
