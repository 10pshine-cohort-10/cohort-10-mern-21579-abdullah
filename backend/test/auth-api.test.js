import { Writable } from "node:stream";
import { expect } from "chai";
import pino from "pino";
import request from "supertest";
import { createApp } from "../dist/app.js";
import { hashPassword, verifyPassword } from "../dist/auth/password.js";
import { createMemoryRepositories } from "./support/memory-repositories.js";

function createTestApp(requestLogger = pino({ level: "silent" })) {
  const repositories = createMemoryRepositories();
  const app = createApp(
    repositories.notesRepository,
    repositories.authRepository,
    requestLogger,
  );

  return { ...repositories, app, agent: request.agent(app) };
}

describe("Authentication API", () => {
  it("registers a user, hashes the password, and returns the current user", async () => {
    const { agent, authRepository } = createTestApp();
    const password = "correct-horse-1";

    const response = await agent
      .post("/api/auth/register")
      .send({ email: "  PERSON@example.com ", password })
      .expect(201);

    expect(response.body.user.email).to.equal("person@example.com");
    expect(response.body.user.passwordHash).to.equal(undefined);
    expect(response.headers["set-cookie"][0]).to.include("HttpOnly");

    const storedUser = await authRepository.findUserByEmail("person@example.com");
    expect(storedUser.passwordHash).not.to.equal(password);
    expect(await verifyPassword(password, storedUser.passwordHash)).to.equal(true);

    const currentUser = await agent.get("/api/auth/me").expect(200);
    expect(currentUser.body.user.email).to.equal("person@example.com");
  });

  it("rejects invalid registration fields and duplicate email addresses", async () => {
    const { agent } = createTestApp();

    await agent
      .post("/api/auth/register")
      .send({ email: "not-an-email", password: "short" })
      .expect(400);

    await agent
      .post("/api/auth/register")
      .send({ email: "person@example.com", password: "correct-horse-1" })
      .expect(201);

    await agent
      .post("/api/auth/register")
      .send({ email: "PERSON@example.com", password: "correct-horse-1" })
      .expect(409);
  });

  it("logs in with a valid password and rejects an invalid password", async () => {
    const { agent, authRepository } = createTestApp();
    const passwordHash = await hashPassword("correct-horse-1");
    await authRepository.createUser("person@example.com", passwordHash);

    await agent
      .post("/api/auth/login")
      .send({ email: "person@example.com", password: "wrong-password" })
      .expect(401);

    const response = await agent
      .post("/api/auth/login")
      .send({ email: "PERSON@example.com", password: "correct-horse-1" })
      .expect(200);

    expect(response.body.user.email).to.equal("person@example.com");
    await agent.get("/api/auth/me").expect(200);
  });

  it("clears the session on logout and rejects later current-user lookups", async () => {
    const { agent } = createTestApp();
    await agent
      .post("/api/auth/register")
      .send({ email: "person@example.com", password: "correct-horse-1" })
      .expect(201);

    await agent.post("/api/auth/logout").expect(204);
    await agent.get("/api/auth/me").expect(401);
    await agent.get("/api/notes").expect(401);
  });

  it("logs account and note actions without credentials or session tokens", async () => {
    const logLines = [];
    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        logLines.push(chunk.toString());
        callback();
      },
    });
    const { agent } = createTestApp(pino({ level: "info" }, logStream));
    const password = "correct-horse-1";

    const registration = await agent
      .post("/api/auth/register")
      .send({ email: "activity@example.com", password })
      .expect(201);
    const sessionCookie = registration.headers["set-cookie"][0];

    await agent.post("/api/auth/logout").expect(204);
    await agent
      .post("/api/auth/login")
      .send({ email: "activity@example.com", password })
      .expect(200);

    const note = await agent
      .post("/api/notes")
      .send({ title: "Draft", content: "Text" })
      .expect(201);
    await agent
      .patch(`/api/notes/${note.body.id}`)
      .send({ title: "Updated" })
      .expect(200);
    await agent.delete(`/api/notes/${note.body.id}`).expect(204);

    const logEntries = logLines.map((line) => JSON.parse(line));
    const activities = logEntries
      .map((entry) => entry.activity)
      .filter((activity) => typeof activity === "string");
    const serializedLogs = logLines.join("");

    expect(activities).to.include.members([
      "auth.registered",
      "auth.logged_out",
      "auth.login.succeeded",
      "note.created",
      "note.updated",
      "note.deleted",
    ]);
    expect(serializedLogs).not.to.include(password);
    expect(serializedLogs).not.to.include(sessionCookie.split(";")[0]);
    expect(serializedLogs).not.to.include("activity@example.com");
  });
});
