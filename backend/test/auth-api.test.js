import { expect } from "chai";
import pino from "pino";
import request from "supertest";
import { createApp } from "../dist/app.js";
import { hashPassword, verifyPassword } from "../dist/auth/password.js";
import { createMemoryRepositories } from "./support/memory-repositories.js";

function createTestApp() {
  const repositories = createMemoryRepositories();
  const app = createApp(
    repositories.notesRepository,
    repositories.authRepository,
    pino({ level: "silent" }),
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
});
