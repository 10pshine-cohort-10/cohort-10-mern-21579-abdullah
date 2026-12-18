import "dotenv/config";
import { authRepository } from "./auth/auth.repository.js";
import { createApp } from "./app.js";
import { logger } from "./logger.js";
import { notesRepository } from "./notes/notes.repository.js";

const port = Number(process.env.PORT ?? 3000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid TCP port number.");
}

const app = createApp(notesRepository, authRepository);

app.listen(port, () => {
  logger.info({ port }, "Notes API listening");
});
