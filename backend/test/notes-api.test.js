import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { expect } from "chai";
import pino from "pino";
import request from "supertest";
import { io as connectSocket } from "socket.io-client";
import { createApp } from "../dist/app.js";
import { createRealtimeServer } from "../dist/realtime.js";
import { createMemoryRepositories } from "./support/memory-repositories.js";

async function createTestApp() {
  const repositories = createMemoryRepositories();
  const app = createApp(
    repositories.notesRepository,
    repositories.authRepository,
    pino({ level: "silent" }),
  );
  const agent = request.agent(app);
  await agent
    .post("/api/auth/register")
    .send({ email: "owner@example.com", password: "correct-horse-1" })
    .expect(201);

  return { ...repositories, app, agent };
}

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

  return {
    agent: request.agent(app),
    app,
    close: () => realtime.close(),
    url: `http://127.0.0.1:${address.port}`,
  };
}

function waitForSocket(socket) {
  return new Promise((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
  });
}

async function registerSocketUser(agent, email) {
  const response = await agent
    .post("/api/auth/register")
    .send({ email, password: "correct-horse-1" })
    .expect(201);

  return response.headers["set-cookie"][0].split(";")[0];
}

describe("Notes API", () => {
  it("requires a signed-in user", async () => {
    const repositories = createMemoryRepositories();
    const app = createApp(
      repositories.notesRepository,
      repositories.authRepository,
      pino({ level: "silent" }),
    );

    await request(app)
      .get("/api/notes")
      .expect(401)
      .expect(({ body }) => expect(body.error).to.be.a("string"));
  });

  it("lists notes belonging to the signed-in user", async () => {
    const { agent } = await createTestApp();
    const response = await agent.get("/api/notes").expect(200);

    expect(response.body).to.deep.equal([]);
  });

  it("creates a note and applies empty-field defaults", async () => {
    const { agent } = await createTestApp();
    const response = await agent
      .post("/api/notes")
      .send({ title: "First note", content: "Remember this" })
      .expect(201);

    expect(response.body.title).to.equal("First note");
    expect(response.body.content).to.equal("Remember this");
    expect(response.body.id).to.be.a("string");

    const emptyNote = await agent
      .post("/api/notes")
      .send({})
      .expect(201);
    expect(emptyNote.body.title).to.equal("");
    expect(emptyNote.body.content).to.equal("");
  });

  it("rejects invalid note fields", async () => {
    const { agent } = await createTestApp();

    await agent
      .post("/api/notes")
      .send({ title: 42 })
      .expect(400)
      .expect(({ body }) => expect(body.error).to.be.a("string"));

    await agent
      .post("/api/notes")
      .send({ title: "x".repeat(201) })
      .expect(400);
  });

  it("returns 400 for malformed IDs and 404 for missing notes", async () => {
    const { agent } = await createTestApp();

    await agent.get("/api/notes/not-a-uuid").expect(400);
    await agent
      .get("/api/notes/00000000-0000-4000-8000-000000000000")
      .expect(404);
  });

  it("updates a note", async () => {
    const { agent } = await createTestApp();
    const created = await agent
      .post("/api/notes")
      .send({ title: "Draft", content: "Text" })
      .expect(201);

    const updated = await agent
      .patch(`/api/notes/${created.body.id}`)
      .send({ title: "Published" })
      .expect(200);

    expect(updated.body.title).to.equal("Published");
    expect(updated.body.content).to.equal("Text");
    await agent
      .patch(`/api/notes/${created.body.id}`)
      .send({})
      .expect(400);
  });

  it("deletes a note", async () => {
    const { agent } = await createTestApp();
    const created = await agent.post("/api/notes").send({}).expect(201);

    await agent.delete(`/api/notes/${created.body.id}`).expect(204);
    await agent.get(`/api/notes/${created.body.id}`).expect(404);
  });

  it("does not let another user read or change a note", async () => {
    const { app, agent: owner } = await createTestApp();
    const otherUser = request.agent(app);
    await otherUser
      .post("/api/auth/register")
      .send({ email: "other@example.com", password: "correct-horse-2" })
      .expect(201);

    const created = await owner
      .post("/api/notes")
      .send({ title: "Private note", content: "Owner only" })
      .expect(201);

    await otherUser.get(`/api/notes/${created.body.id}`).expect(404);
    await otherUser
      .patch(`/api/notes/${created.body.id}`)
      .send({ title: "Changed" })
      .expect(404);
    await otherUser.delete(`/api/notes/${created.body.id}`).expect(404);
    await owner.get(`/api/notes/${created.body.id}`).expect(200);
  });
});

describe("Realtime note events", () => {
  it("authenticates sockets and sends changes only to the note owner", async () => {
    const realtimeApp = await startRealtimeApp();
    const ownerCookie = await registerSocketUser(
      realtimeApp.agent,
      "owner@example.com",
    );
    const otherAgent = request.agent(realtimeApp.app);
    const otherCookie = await registerSocketUser(
      otherAgent,
      "other@example.com",
    );
    const ownerSocket = connectSocket(realtimeApp.url, {
      transports: ["websocket"],
      extraHeaders: { Cookie: ownerCookie },
      reconnection: false,
    });
    const otherSocket = connectSocket(realtimeApp.url, {
      transports: ["websocket"],
      extraHeaders: { Cookie: otherCookie },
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

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const integrationRun = process.env.npm_lifecycle_event === "test:integration";

if (integrationRun && !testDatabaseUrl) {
  throw new Error("Set TEST_DATABASE_URL to run PostgreSQL integration tests.");
}

if (testDatabaseUrl) {
  const databaseName = decodeURIComponent(
    new URL(testDatabaseUrl).pathname.slice(1),
  );
  if (!databaseName.endsWith("_test")) {
    throw new Error("PostgreSQL integration tests require a database ending in _test.");
  }

  process.env.DATABASE_URL = testDatabaseUrl;
  const [{ authRepository }, { notesRepository }, { prisma }] = await Promise.all([
    import("../dist/auth/auth.repository.js"),
    import("../dist/notes/notes.repository.js"),
    import("../dist/db/client.js"),
  ]);
  const integrationApp = createApp(
    notesRepository,
    authRepository,
    pino({ level: "silent" }),
  );
  const createdUserIds = [];

  async function registerPostgresUser() {
    const agent = request.agent(integrationApp);
    const response = await agent
      .post("/api/auth/register")
      .send({
        email: `postgres-${randomUUID()}@example.test`,
        password: "correct-horse-1",
      })
      .expect(201);

    createdUserIds.push(response.body.user.id);
    return { agent, userId: response.body.user.id };
  }

  describe("PostgreSQL integration", () => {
    afterEach(async () => {
      if (createdUserIds.length === 0) return;

      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds.splice(0) } },
      });
    });

    after(async () => {
      await prisma.$disconnect();
    });

    it("persists and updates notes through the real repositories", async () => {
      const { agent, userId } = await registerPostgresUser();
      const created = await agent
        .post("/api/notes")
        .send({
          title: "PostgreSQL note",
          content: "Stored in the test database",
        })
        .expect(201);

      const stored = await prisma.note.findUnique({
        where: { id: created.body.id },
      });
      expect(stored).to.include({
        id: created.body.id,
        userId,
        title: "PostgreSQL note",
        content: "Stored in the test database",
      });

      await agent
        .patch(`/api/notes/${created.body.id}`)
        .send({ title: "Updated PostgreSQL note" })
        .expect(200);

      const updated = await prisma.note.findUnique({
        where: { id: created.body.id },
      });
      expect(updated.title).to.equal("Updated PostgreSQL note");

      await agent.delete(`/api/notes/${created.body.id}`).expect(204);
      expect(
        await prisma.note.findUnique({ where: { id: created.body.id } }),
      ).to.equal(null);
    });

    it("keeps notes isolated by their PostgreSQL user relationship", async () => {
      const owner = await registerPostgresUser();
      const anotherUser = await registerPostgresUser();
      const ownerNote = await owner.agent
        .post("/api/notes")
        .send({ title: "Owner note" })
        .expect(201);
      await anotherUser.agent
        .post("/api/notes")
        .send({ title: "Other note" })
        .expect(201);

      const response = await owner.agent.get("/api/notes").expect(200);
      expect(response.body.map((note) => note.id)).to.deep.equal([
        ownerNote.body.id,
      ]);
    });
  });
}
