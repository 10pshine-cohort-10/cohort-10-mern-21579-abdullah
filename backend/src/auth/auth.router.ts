import { randomBytes } from "node:crypto";
import { Router, type Response } from "express";
import { HttpError } from "../http-error.js";
import { hashPassword, verifyPassword } from "./password.js";
import type { AuthRepository, PublicUser } from "./auth.repository.js";
import {
  hashSessionToken,
  readSessionToken,
  requireAuth,
  sessionCookieName,
  sessionCookieOptions,
  sessionDurationMs,
} from "./auth.middleware.js";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Credentials = {
  email: string;
  password: string;
};

function parseCredentials(value: unknown): Credentials {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new HttpError(400, "Request body must be a JSON object.");
  }

  const body = value as Record<string, unknown>;
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (email.length > 320 || !emailPattern.test(email)) {
    throw new HttpError(400, "Enter a valid email address.");
  }

  const passwordLength = Buffer.byteLength(password, "utf8");
  if (passwordLength < 8 || passwordLength > 72) {
    throw new HttpError(400, "Password must be between 8 and 72 bytes.");
  }

  return { email, password };
}

function publicUser(user: PublicUser): PublicUser {
  return { id: user.id, email: user.email };
}

function isUniqueEmailError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

export function createAuthRouter(repository: AuthRepository): Router {
  const router = Router();
  const authenticate = requireAuth(repository);

  async function startSession(userId: string, response: Response) {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + sessionDurationMs);

    await repository.createSession(userId, hashSessionToken(token), expiresAt);
    response.cookie(sessionCookieName, token, {
      ...sessionCookieOptions(),
      expires: expiresAt,
    });
  }

  router.post("/register", async (request, response) => {
    const { email, password } = parseCredentials(request.body);
    const existingUser = await repository.findUserByEmail(email);

    if (existingUser) {
      throw new HttpError(409, "An account with this email already exists.");
    }

    const passwordHash = await hashPassword(password);
    let user;

    try {
      user = await repository.createUser(email, passwordHash);
    } catch (error) {
      if (isUniqueEmailError(error)) {
        throw new HttpError(409, "An account with this email already exists.");
      }
      throw error;
    }

    await startSession(user.id, response);
    request.log.info({ activity: "auth.registered", userId: user.id }, "user registered");
    response.status(201).json({ user: publicUser(user) });
  });

  router.post("/login", async (request, response) => {
    const { email, password } = parseCredentials(request.body);
    const user = await repository.findUserByEmail(email);

    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      request.log.warn({ activity: "auth.login.failed" }, "login rejected");
      throw new HttpError(401, "Email or password is incorrect.");
    }

    await startSession(user.id, response);
    request.log.info({ activity: "auth.login.succeeded", userId: user.id }, "user logged in");
    response.json({ user: publicUser(user) });
  });

  router.post("/logout", async (request, response) => {
    const token = readSessionToken(request);

    if (token) {
      await repository.deleteSession(hashSessionToken(token));
    }

    response.clearCookie(sessionCookieName, sessionCookieOptions());
    request.log.info({ activity: "auth.logged_out" }, "user logged out");
    response.status(204).end();
  });

  router.get("/me", authenticate, (request, response) => {
    response.json({ user: request.currentUser });
  });

  return router;
}
