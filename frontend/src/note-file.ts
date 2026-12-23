import {
  AlignmentType,
  Document,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  TextRun as WordTextRun,
  UnderlineType,
} from "docx";
import {
  documentFromLegacyMarkdown,
  parseRichTextDocument,
  type RichTextBlock,
  type RichTextDocument,
  type TextRun,
} from "./RichTextContent";
import type { Note, NoteFields } from "./types";

const maxImportNotes = 1000;
const maxContentLength = 1_000_000;
const wordDocumentMimeType =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function createWordRuns(runs: TextRun[], fontSize: number): WordTextRun[] {
  return runs.map(
    (run) =>
      new WordTextRun({
        text: run.text,
        bold: run.bold,
        italics: run.italic,
        underline: run.underline ? { type: UnderlineType.SINGLE } : undefined,
        font: run.code ? "Consolas" : "Arial",
        size: fontSize * 2,
      }),
  );
}

function createNoteParagraphs(note: Note, listInstance: { value: number }) {
  const content =
    parseRichTextDocument(note.content) ??
    documentFromLegacyMarkdown(note.content);
  const paragraphs: Paragraph[] = [
    new Paragraph({
      text: note.title || "Untitled note",
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 240, after: 120 },
    }),
  ];
  const list = {
    listType: null as "bullets" | "numbers" | null,
    listInstance: 0,
    nextListInstance() {
      listInstance.value += 1;
      return listInstance.value;
    },
  };

  for (const block of content.blocks) {
    paragraphs.push(createBlockParagraph(block, content, list));
  }

  return paragraphs;
}

function createBlockParagraph(
  block: RichTextBlock,
  document: RichTextDocument,
  list: {
    listType: "bullets" | "numbers" | null;
    listInstance: number;
    nextListInstance: () => number;
  },
): Paragraph {
  const children = createWordRuns(
    block.runs,
    block.type === "heading"
      ? Math.max(document.fontSize + 4, 20)
      : document.fontSize,
  );
  const alignment = {
    left: AlignmentType.LEFT,
    center: AlignmentType.CENTER,
    right: AlignmentType.RIGHT,
  }[document.alignment];

  if (block.type === "list-item") {
    if (list.listType !== block.listType) {
      list.listType = block.listType;
      list.listInstance = list.nextListInstance();
    }

    return new Paragraph({
      children,
      alignment,
      numbering: {
        reference:
          block.listType === "bullets" ? "notes-bullets" : "notes-numbers",
        level: 0,
        instance: list.listInstance,
      },
    });
  }

  list.listType = null;

  if (block.type === "heading") {
    return new Paragraph({
      children,
      heading: HeadingLevel.HEADING_2,
      alignment,
      spacing: { before: 160, after: 80 },
    });
  }

  return new Paragraph({
    children,
    alignment,
    indent: block.type === "quote" ? { left: 360, right: 180 } : undefined,
    spacing: { after: 100 },
  });
}

export async function createNotesWordExport(notes: Note[]): Promise<Blob> {
  const listInstance = { value: 0 };
  const document = new Document({
    title: "Notes export",
    creator: "Notes App",
    numbering: {
      config: [
        {
          reference: "notes-bullets",
          levels: [
            {
              level: 0,
              format: LevelFormat.BULLET,
              text: "•",
              alignment: AlignmentType.LEFT,
            },
          ],
        },
        {
          reference: "notes-numbers",
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "%1.",
              alignment: AlignmentType.LEFT,
            },
          ],
        },
      ],
    },
    sections: [
      {
        children: notes.flatMap((note) => createNoteParagraphs(note, listInstance)),
      },
    ],
  });

  const file = await Packer.toBlob(document);
  return file.type === wordDocumentMimeType
    ? file
    : new Blob([file], { type: wordDocumentMimeType });
}

export function parseNotesImport(fileContent: string): NoteFields[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fileContent);
  } catch {
    throw new Error("This file is not valid JSON.");
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    Array.isArray(parsed) ||
    !("format" in parsed) ||
    parsed.format !== "notes-app-export" ||
    !("version" in parsed) ||
    parsed.version !== 1 ||
    !("notes" in parsed) ||
    !Array.isArray(parsed.notes)
  ) {
    throw new Error("This file is not a Notes app export.");
  }

  if (parsed.notes.length === 0) {
    throw new Error("This file does not contain any notes.");
  }
  if (parsed.notes.length > maxImportNotes) {
    throw new Error(`You can import up to ${maxImportNotes} notes at a time.`);
  }

  return parsed.notes.map((note, index) => {
    if (
      typeof note !== "object" ||
      note === null ||
      Array.isArray(note) ||
      !("title" in note) ||
      typeof note.title !== "string" ||
      note.title.length > 200 ||
      !("content" in note) ||
      typeof note.content !== "string" ||
      note.content.length > maxContentLength
    ) {
      throw new Error(`Note ${index + 1} has invalid title or content.`);
    }

    return { title: note.title, content: note.content };
  });
}
