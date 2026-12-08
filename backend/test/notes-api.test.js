import { randomUUID } from "node:crypto";
import { expect } from "chai";
import pino from "pino";
import request from "supertest";
import { createApp } from "../dist/app.js";

function createTestApp() {
  const notes = [];
  const repository = {
    list: async () =>
      [...notes].sort(
        (left, right) => right.updatedAt.getTime() - left.updatedAt.getTime(),
      ),
    findById: async (id) => notes.find((note) => note.id === id) ?? null,
    create: async (fields) => {
      const now = new Date();
      const note = {
        id: randomUUID(),
        ...fields,
        createdAt: now,
        updatedAt: now,
      };
      notes.push(note);
      return note;
    },
    update: async (id, changes) => {
      const note = notes.find((item) => item.id === id);
      if (!note) throw new Error("Test note was not found.");
      Object.assign(note, changes, { updatedAt: new Date() });
      return note;
    },
    delete: async (id) => {
      const index = notes.findIndex((note) => note.id === id);
      if (index === -1) throw new Error("Test note was not found.");
      notes.splice(index, 1);
    },
  };

  return { app: createApp(repository, pino({ level: "silent" })) };
}

describe("Notes API", () => {
  it("lists notes", async () => {
    const { app } = createTestApp();
    const response = await request(app).get("/api/notes").expect(200);

    expect(response.body).to.deep.equal([]);
  });

  it("creates a note and applies empty-field defaults", async () => {
    const { app } = createTestApp();
    const response = await request(app)
      .post("/api/notes")
      .send({ title: "First note", content: "Remember this" })
      .expect(201);

    expect(response.body.title).to.equal("First note");
    expect(response.body.content).to.equal("Remember this");
    expect(response.body.id).to.be.a("string");

    const emptyNote = await request(app)
      .post("/api/notes")
      .send({})
      .expect(201);
    expect(emptyNote.body.title).to.equal("");
    expect(emptyNote.body.content).to.equal("");
  });

  it("rejects invalid note fields", async () => {
    const { app } = createTestApp();

    await request(app)
      .post("/api/notes")
      .send({ title: 42 })
      .expect(400)
      .expect(({ body }) => expect(body.error).to.be.a("string"));

    await request(app)
      .post("/api/notes")
      .send({ title: "x".repeat(201) })
      .expect(400);
  });

  it("returns 400 for malformed IDs and 404 for missing notes", async () => {
    const { app } = createTestApp();

    await request(app).get("/api/notes/not-a-uuid").expect(400);
    await request(app)
      .get("/api/notes/00000000-0000-4000-8000-000000000000")
      .expect(404);
  });

  it("updates a note", async () => {
    const { app } = createTestApp();
    const created = await request(app)
      .post("/api/notes")
      .send({ title: "Draft", content: "Text" })
      .expect(201);

    const updated = await request(app)
      .patch(`/api/notes/${created.body.id}`)
      .send({ title: "Published" })
      .expect(200);

    expect(updated.body.title).to.equal("Published");
    expect(updated.body.content).to.equal("Text");
    await request(app)
      .patch(`/api/notes/${created.body.id}`)
      .send({})
      .expect(400);
  });

  it("deletes a note", async () => {
    const { app } = createTestApp();
    const created = await request(app).post("/api/notes").send({}).expect(201);

    await request(app).delete(`/api/notes/${created.body.id}`).expect(204);
    await request(app).get(`/api/notes/${created.body.id}`).expect(404);
  });
});
