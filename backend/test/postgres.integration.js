import { randomUUID } from "node:crypto";
import { after, afterEach, describe, it } from "mocha";
import { expect } from "chai";
import pino from "pino";
import request from "supertest";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl) {
  throw new Error("Set TEST_DATABASE_URL to run PostgreSQL integration tests.");
}

const databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1));
if (!databaseName.endsWith("_test")) {
  throw new Error("PostgreSQL integration tests require a database ending in _test.");
}

process.env.DATABASE_URL = testDatabaseUrl;

const [{ createApp }, { authRepository }, { notesRepository }, { prisma }] =
  await Promise.all([
    import("../dist/app.js"),
    import("../dist/auth/auth.repository.js"),
    import("../dist/notes/notes.repository.js"),
    import("../dist/db/client.js"),
  ]);

const createdUserIds = [];
const app = createApp(
  notesRepository,
  authRepository,
  pino({ level: "silent" }),
);

async function registerUser() {
  const agent = request.agent(app);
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
    const { agent, userId } = await registerUser();
    const created = await agent
      .post("/api/notes")
      .send({ title: "PostgreSQL note", content: "Stored in the test database" })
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
    const owner = await registerUser();
    const anotherUser = await registerUser();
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
