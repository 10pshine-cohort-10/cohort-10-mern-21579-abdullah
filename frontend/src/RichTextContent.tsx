import type { ReactNode } from "react";
import MarkdownContent from "./MarkdownContent";
import { parseMarkdownRuns } from "./markdown-inline";

export type TextRun = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  code?: boolean;
};

export type RichTextBlock =
  | { type: "paragraph"; runs: TextRun[] }
  | { type: "heading"; level: 1 | 2 | 3; runs: TextRun[] }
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
const blockTags = new Set([
  "P",
  "DIV",
  "UL",
  "OL",
  "BLOCKQUOTE",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
]);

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
    const run: TextRun = { text: item.text };
    if (item.bold === true) run.bold = true;
    if (item.italic === true) run.italic = true;
    if (item.underline === true) run.underline = true;
    if (item.code === true) run.code = true;
    runs.push(run);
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

    if (item.type === "paragraph") {
      blocks.push({ type: "paragraph", runs });
    } else if (item.type === "heading") {
      const level = item.level === 2 || item.level === 3 ? item.level : 1;
      blocks.push({ type: "heading", level, runs });
    } else if (item.type === "quote") {
      blocks.push({ type: "quote", runs });
    } else if (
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

export function richTextDocumentToPlainText(value: string): string {
  const document =
    parseRichTextDocument(value) ?? documentFromLegacyMarkdown(value);

  return document.blocks
    .map((block) => block.runs.map((run) => run.text).join(""))
    .join("\n");
}

export function documentFromLegacyMarkdown(value: string): RichTextDocument {
  const blocks: RichTextBlock[] = [];

  for (const line of value.split("\n")) {
    if (!line.trim()) continue;

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    const quote = line.match(/^>\s?(.*)$/);
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    const numbered = line.match(/^\s*\d+\.\s+(.+)$/);

    if (heading) {
      blocks.push({
        type: "heading",
        level: heading[1].length as 1 | 2 | 3,
        runs: parseMarkdownRuns(heading[2]),
      });
    } else if (quote) {
      blocks.push({ type: "quote", runs: parseMarkdownRuns(quote[1]) });
    } else if (bullet) {
      blocks.push({
        type: "list-item",
        listType: "bullets",
        runs: parseMarkdownRuns(bullet[1]),
      });
    } else if (numbered) {
      blocks.push({
        type: "list-item",
        listType: "numbers",
        runs: parseMarkdownRuns(numbered[1]),
      });
    } else {
      blocks.push({ type: "paragraph", runs: parseMarkdownRuns(line) });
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
        ? `h${block.level + 1}`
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
    const text = node.textContent?.replace(/\u200B/g, "") ?? "";
    return text ? [{ text, ...marks }] : [];
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return [];

  const element = node as Element;
  if (element.tagName === "BR") return [{ text: "\n", ...marks }];

  const nextMarks = { ...marks };
  if (element.tagName === "B" || element.tagName === "STRONG") nextMarks.bold = true;
  if (element.tagName === "I" || element.tagName === "EM") nextMarks.italic = true;
  if (element.tagName === "U") nextMarks.underline = true;
  if (element.tagName === "CODE") nextMarks.code = true;

  const runs = Array.from(element.childNodes).flatMap((child) =>
    nodeRuns(child, nextMarks),
  );
  const mergedRuns: TextRun[] = [];

  for (const run of runs) {
    const previous = mergedRuns[mergedRuns.length - 1];
    const sameMarks =
      previous &&
      Boolean(previous.bold) === Boolean(run.bold) &&
      Boolean(previous.italic) === Boolean(run.italic) &&
      Boolean(previous.underline) === Boolean(run.underline) &&
      Boolean(previous.code) === Boolean(run.code);

    if (sameMarks) previous.text += run.text;
    else mergedRuns.push({ ...run });
  }

  return mergedRuns;
}

export function richTextDocumentFromHtml(
  html: string,
  fontSize: number,
  alignment: TextAlignment,
): RichTextDocument {
  const body = document.createElement("div");
  body.innerHTML = html;
  const blocks: RichTextBlock[] = [];

  function runsForBlock(element: Element): TextRun[] {
    const children = Array.from(element.childNodes);
    if (
      children.length === 1 &&
      children[0].nodeType === Node.ELEMENT_NODE &&
      (children[0] as Element).tagName === "BR"
    ) {
      return [];
    }
    return nodeRuns(element);
  }

  function appendNode(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? "";
      if (text.trim()) blocks.push({ type: "paragraph", runs: [{ text }] });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const element = node as Element;
    const tag = element.tagName;
    if (tag === "UL" || tag === "OL") {
      const listType = tag === "OL" ? "numbers" : "bullets";
      for (const item of Array.from(element.children)) {
        if (item.tagName === "LI") {
          blocks.push({ type: "list-item", listType, runs: runsForBlock(item) });
        }
      }
      return;
    }

    if (/^H[1-6]$/.test(tag)) {
      const headingNumber = Number(tag.slice(1));
      const level = Math.min(Math.max(headingNumber - 1, 1), 3) as 1 | 2 | 3;
      blocks.push({ type: "heading", level, runs: runsForBlock(element) });
      return;
    }

    if (tag === "BLOCKQUOTE") {
      const nestedBlocks = Array.from(element.children).filter(
        (child) => child.tagName === "P" || child.tagName === "DIV",
      );
      if (nestedBlocks.length > 0) {
        for (const child of nestedBlocks) {
          blocks.push({ type: "quote", runs: runsForBlock(child) });
        }
      } else {
        blocks.push({ type: "quote", runs: runsForBlock(element) });
      }
      return;
    }

    const hasNestedBlocks =
      tag === "DIV" &&
      Array.from(element.children).some((child) => blockTags.has(child.tagName));
    if (hasNestedBlocks) {
      for (const child of Array.from(element.childNodes)) appendNode(child);
      return;
    }

    blocks.push({ type: "paragraph", runs: runsForBlock(element) });
  }

  for (const node of Array.from(body.childNodes)) appendNode(node);

  return {
    format: "notes-rich-text",
    version: 1,
    fontSize: fontSizes.includes(fontSize) ? fontSize : 18,
    alignment,
    blocks: blocks.some((block) => block.runs.some((run) => run.text.trim()))
      ? blocks
      : [],
  };
}

function renderRuns(runs: TextRun[], prefix: string): ReactNode[] {
  return runs.map((run, index) => {
    const contentParts = run.text.split("\n").flatMap((part, partIndex) =>
      partIndex === 0
        ? [part]
        : [<br key={`${prefix}-${index}-break-${partIndex}`} />, part],
    );
    let content: ReactNode = contentParts;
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
    if (block.type === "heading") {
      const Heading = `h${block.level + 1}` as "h2" | "h3" | "h4";
      rendered.push(<Heading key={`block-${index}`}>{content}</Heading>);
    } else if (block.type === "quote") {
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
