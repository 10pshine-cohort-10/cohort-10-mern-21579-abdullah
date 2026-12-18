import { expect } from "chai";
import pino from "pino";
import request from "supertest";
import { createApp } from "../dist/app.js";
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
