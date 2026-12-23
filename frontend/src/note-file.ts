import type { Note, NoteFields } from "./types";

const maxImportNotes = 1000;
const maxContentLength = 1_000_000;

export function createNotesExport(notes: Note[]): string {
  return JSON.stringify(
    {
      format: "notes-app-export",
      version: 1,
      exportedAt: new Date().toISOString(),
      notes: notes.map(({ title, content }) => ({ title, content })),
    },
    null,
    2,
  );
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
