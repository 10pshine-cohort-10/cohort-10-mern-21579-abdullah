import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import type { AuthRepository } from "./auth/auth.repository.js";
import { hashSessionToken, readSessionToken } from "./auth/auth.middleware.js";

export type NoteChangeEvent = {
  action: "created" | "updated" | "deleted";
  noteId: string;
};

export type NoteChangePublisher = (
  userId: string,
  event: NoteChangeEvent,
) => void;

export function createRealtimeServer(
  httpServer: HttpServer,
  authRepository: AuthRepository,
) {
  const io = new Server(httpServer, {
    cors: {
      origin: process.env.FRONTEND_ORIGIN ?? "http://localhost:5173",
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const token = readSessionToken({ headers: socket.handshake.headers });

    if (!token) {
      next(new Error("Please log in to connect."));
      return;
    }

    try {
      const session = await authRepository.findSession(hashSessionToken(token));
      if (!session) {
        next(new Error("Please log in to connect."));
        return;
      }

      socket.data.userId = session.user.id;
      next();
    } catch {
      next(new Error("Unable to verify the session."));
    }
  });

  io.on("connection", (socket) => {
    void socket.join(`user:${socket.data.userId}`);
  });

  const publishNoteChange: NoteChangePublisher = (userId, event) => {
    io.to(`user:${userId}`).emit("notes:changed", event);
  };

  return {
    close: () => new Promise<void>((resolve) => io.close(() => resolve())),
    publishNoteChange,
  };
}
