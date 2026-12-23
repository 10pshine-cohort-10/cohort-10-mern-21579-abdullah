import { createHash } from "node:crypto";
import type { Request, RequestHandler } from "express";
import { HttpError } from "../http-error.js";
import type { AuthRepository, PublicUser } from "./auth.repository.js";

export const sessionCookieName = "notes_session";
export const sessionDurationMs = 7 * 24 * 60 * 60 * 1000;

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
  };
}

export function readSessionToken(
  request: Pick<Request, "headers">,
): string | null {
  const cookieHeader = request.headers.cookie;
  if (!cookieHeader) return null;

  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${sessionCookieName}=`));

  return cookie ? cookie.slice(sessionCookieName.length + 1) || null : null;
}

declare global {
  namespace Express {
    interface Request {
      currentUser?: PublicUser;
    }
  }
}

export function requireAuth(repository: AuthRepository): RequestHandler {
  return async (request, _response, next) => {
    const token = readSessionToken(request);

    if (!token) {
      next(new HttpError(401, "Please log in to continue."));
      return;
    }

    const session = await repository.findSession(hashSessionToken(token));

    if (!session) {
      next(new HttpError(401, "Please log in to continue."));
      return;
    }

    request.currentUser = session.user;
    next();
  };
}
