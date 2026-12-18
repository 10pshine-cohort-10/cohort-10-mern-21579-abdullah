import { Router } from "express";
import { HttpError } from "../http-error.js";
import type {
  NoteChanges,
  NoteFields,
  NotesRepository,
} from "./notes.repository.js";

const noteIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseNoteFields(
  value: unknown,
  partial = false,
): NoteFields | NoteChanges {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new HttpError(400, "Request body must be a JSON object.");
  }

  const body = value as Record<string, unknown>;
  const fields: NoteChanges = {};

  if (Object.hasOwn(body, "title")) {
    if (typeof body.title !== "string" || body.title.length > 200) {
      throw new HttpError(
        400,
        "Title must be a string of at most 200 characters.",
      );
    }
    fields.title = body.title;
  }

  if (Object.hasOwn(body, "content")) {
    if (typeof body.content !== "string") {
      throw new HttpError(400, "Content must be a string.");
    }
    fields.content = body.content;
  }

  if (partial) {
    if (Object.keys(fields).length === 0) {
      throw new HttpError(400, "Provide a title or content to update.");
    }
    return fields;
  }

  return {
    title: fields.title ?? "",
    content: fields.content ?? "",
  };
}

function readNoteId(value: string): string {
  if (!noteIdPattern.test(value)) {
    throw new HttpError(400, "Note ID must be a valid UUID.");
  }
  return value;
}

export function createNotesRouter(repository: NotesRepository): Router {
  const router = Router();

  router.get("/", async (request, response) => {
    response.json(await repository.list(request.currentUser!.id));
  });

  router.post("/", async (request, response) => {
    const fields = parseNoteFields(request.body) as NoteFields;
    const note = await repository.create(request.currentUser!.id, fields);
    response.status(201).json(note);
  });

  router.get("/:id", async (request, response) => {
    const id = readNoteId(request.params.id);
    const note = await repository.findById(id, request.currentUser!.id);

    if (!note) {
      throw new HttpError(404, "Note not found.");
    }

    response.json(note);
  });

  router.patch("/:id", async (request, response) => {
    const id = readNoteId(request.params.id);
    const userId = request.currentUser!.id;
    const existingNote = await repository.findById(id, userId);

    if (!existingNote) {
      throw new HttpError(404, "Note not found.");
    }

    const changes = parseNoteFields(request.body, true) as NoteChanges;
    response.json(await repository.update(id, userId, changes));
  });

  router.delete("/:id", async (request, response) => {
    const id = readNoteId(request.params.id);
    const userId = request.currentUser!.id;
    const existingNote = await repository.findById(id, userId);

    if (!existingNote) {
      throw new HttpError(404, "Note not found.");
    }

    await repository.delete(id, userId);
    response.status(204).end();
  });

  return router;
}
