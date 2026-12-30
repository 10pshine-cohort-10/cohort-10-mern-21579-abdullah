import "dotenv/config";
import { createServer } from "node:http";
import { authRepository } from "./auth/auth.repository.js";
import { createApp } from "./app.js";
import { logger } from "./logger.js";
import { notesRepository } from "./notes/notes.repository.js";
import {
  createRealtimeServer,
  type NoteChangePublisher,
} from "./realtime.js";

const port = Number(process.env.PORT ?? 3000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid TCP port number.");
}

let publishNoteChange: NoteChangePublisher = () => {};
const app = createApp(
  notesRepository,
  authRepository,
  logger,
  (userId, event) => publishNoteChange(userId, event),
);
const server = createServer(app);
const realtime = createRealtimeServer(server, authRepository);
publishNoteChange = realtime.publishNoteChange;

server.listen(port, () => {
  logger.info({ port }, "Notes API listening");
});
