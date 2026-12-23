import type { AuthUser, Note, NoteFields } from "./types";

const notesUrl = "/api/notes";
const authUrl = "/api/auth";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function sendRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    credentials: "same-origin",
    headers: {
      ...(options?.body ? { "Content-Type": "application/json" } : {}),
      ...options?.headers,
    },
  });

  if (!response.ok) {
    const result = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;

    throw new ApiError(
      result?.error ?? "Something went wrong. Please try again.",
      response.status,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

async function sendAuthRequest(
  path: string,
  email?: string,
  password?: string,
): Promise<AuthUser> {
  const response = await sendRequest<{ user: AuthUser }>(`${authUrl}/${path}`, {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

  return response.user;
}

export function registerUser(email: string, password: string): Promise<AuthUser> {
  return sendAuthRequest("register", email, password);
}

export function loginUser(email: string, password: string): Promise<AuthUser> {
  return sendAuthRequest("login", email, password);
}

export async function logoutUser(): Promise<void> {
  await sendRequest<void>(`${authUrl}/logout`, { method: "POST" });
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    const response = await sendRequest<{ user: AuthUser }>(`${authUrl}/me`);
    return response.user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function getNotes(): Promise<Note[]> {
  return sendRequest<Note[]>(notesUrl);
}

export function createNote(fields: NoteFields): Promise<Note> {
  return sendRequest<Note>(notesUrl, {
    method: "POST",
    body: JSON.stringify(fields),
  });
}

export function updateNote(id: string, fields: NoteFields): Promise<Note> {
  return sendRequest<Note>(`${notesUrl}/${id}`, {
    method: "PATCH",
    body: JSON.stringify(fields),
  });
}

export function deleteNote(id: string): Promise<void> {
  return sendRequest<void>(`${notesUrl}/${id}`, { method: "DELETE" });
}
