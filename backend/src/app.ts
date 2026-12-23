import express, { type ErrorRequestHandler } from "express";
import pinoHttp from "pino-http";
import type { AuthRepository } from "./auth/auth.repository.js";
import { createAuthRouter } from "./auth/auth.router.js";
import { requireAuth } from "./auth/auth.middleware.js";
import { HttpError } from "./http-error.js";
import { logger } from "./logger.js";
import type { NotesRepository } from "./notes/notes.repository.js";
import { createNotesRouter } from "./notes/notes.router.js";
import type { NoteChangePublisher } from "./realtime.js";

export function createApp(
  notesRepository: NotesRepository,
  authRepository: AuthRepository,
  requestLogger = logger,
  publishNoteChange?: NoteChangePublisher,
) {
  const app = express();

  app.use(
    pinoHttp({
      logger: requestLogger,
      redact: [
        "req.headers.cookie",
        "req.headers.authorization",
        "res.headers.set-cookie",
      ],
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use("/api/auth", createAuthRouter(authRepository));
  app.use(
    "/api/notes",
    requireAuth(authRepository),
    createNotesRouter(notesRepository, publishNoteChange),
  );

  app.use((_request, response) => {
    response.status(404).json({ error: "Route not found." });
  });

  const errorHandler: ErrorRequestHandler = (
    error,
    _request,
    response,
    _next,
  ) => {
    const statusCode =
      error instanceof HttpError
        ? error.statusCode
        : typeof error === "object" &&
            error !== null &&
            "status" in error &&
            error.status === 400
          ? 400
          : 500;
    const message =
      statusCode < 500 && error instanceof Error
        ? error.message
        : "An unexpected error occurred.";

    if (statusCode >= 500) {
      requestLogger.error({ err: error }, "Unhandled API error");
    }

    response.status(statusCode).json({ error: message });
  };

  app.use(errorHandler);

  return app;
}
