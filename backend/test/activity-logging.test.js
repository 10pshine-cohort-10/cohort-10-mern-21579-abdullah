import { Writable } from "node:stream";
import { expect } from "chai";
import pino from "pino";
import request from "supertest";
import { createApp } from "../dist/app.js";
import { createMemoryRepositories } from "./support/memory-repositories.js";

describe("Activity logging", () => {
  it("logs account and note actions without credentials or session tokens", async () => {
    const logLines = [];
    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        logLines.push(chunk.toString());
        callback();
      },
    });
    const logger = pino({ level: "info" }, logStream);
    const repositories = createMemoryRepositories();
    const app = createApp(
      repositories.notesRepository,
      repositories.authRepository,
      logger,
    );
    const agent = request.agent(app);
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
