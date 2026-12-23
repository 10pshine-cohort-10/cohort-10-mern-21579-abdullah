import { createServer } from "node:http";
import { expect } from "chai";
import pino from "pino";
import request from "supertest";
import { io as connectSocket } from "socket.io-client";
import { createApp } from "../dist/app.js";
import { createRealtimeServer } from "../dist/realtime.js";
import { createMemoryRepositories } from "./support/memory-repositories.js";

async function startRealtimeApp() {
  const repositories = createMemoryRepositories();
  let publishNoteChange = () => {};
  const app = createApp(
    repositories.notesRepository,
    repositories.authRepository,
    pino({ level: "silent" }),
    (userId, event) => publishNoteChange(userId, event),
  );
  const server = createServer(app);
  const realtime = createRealtimeServer(server, repositories.authRepository);

  publishNoteChange = realtime.publishNoteChange;
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Could not read the Socket.IO test server port.");
  }
  const url = `http://127.0.0.1:${address.port}`;

  return {
    app,
    agent: request.agent(app),
    close: () => realtime.close(),
    repositories,
    url,
  };
}

function waitForSocket(socket) {
  return new Promise((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
  });
}

async function register(agent, email) {
  const response = await agent
    .post("/api/auth/register")
    .send({ email, password: "correct-horse-1" })
    .expect(201);

  return {
    cookie: response.headers["set-cookie"][0].split(";")[0],
    userId: response.body.user.id,
  };
}

describe("Realtime note events", () => {
  it("authenticates sockets and sends changes only to the note owner", async () => {
    const realtimeApp = await startRealtimeApp();
    const owner = await register(realtimeApp.agent, "owner@example.com");
    const otherAgent = request.agent(realtimeApp.app);
    const otherUser = await register(otherAgent, "other@example.com");
    const ownerSocket = connectSocket(realtimeApp.url, {
      transports: ["websocket"],
      extraHeaders: { Cookie: owner.cookie },
      reconnection: false,
    });
    const otherSocket = connectSocket(realtimeApp.url, {
      transports: ["websocket"],
      extraHeaders: { Cookie: otherUser.cookie },
      reconnection: false,
    });
    let otherUserReceivedEvent = false;
    otherSocket.on("notes:changed", () => {
      otherUserReceivedEvent = true;
    });

    try {
      await Promise.all([waitForSocket(ownerSocket), waitForSocket(otherSocket)]);
      const receivedEvent = new Promise((resolve) => {
        ownerSocket.once("notes:changed", resolve);
      });
      const note = await realtimeApp.agent
        .post("/api/notes")
        .send({ title: "Realtime note" })
        .expect(201);

      expect(await receivedEvent).to.deep.equal({
        action: "created",
        noteId: note.body.id,
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(otherUserReceivedEvent).to.equal(false);
    } finally {
      ownerSocket.disconnect();
      otherSocket.disconnect();
      await realtimeApp.close();
    }
  });

  it("rejects sockets without a valid session cookie", async () => {
    const realtimeApp = await startRealtimeApp();
    const unauthenticatedSocket = connectSocket(realtimeApp.url, {
      transports: ["websocket"],
      reconnection: false,
    });

    try {
      const error = await new Promise((resolve) => {
        unauthenticatedSocket.once("connect_error", resolve);
      });
      expect(error.message).to.equal("Please log in to connect.");
    } finally {
      unauthenticatedSocket.disconnect();
      await realtimeApp.close();
    }
  });
});
