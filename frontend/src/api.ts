import type { Note, NoteFields } from "./types";

const notesUrl = "/api/notes";

async function sendRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      ...(options?.body ? { "Content-Type": "application/json" } : {}),
      ...options?.headers,
    },
  });

  if (!response.ok) {
    const result = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;

    throw new Error(result?.error ?? "Something went wrong. Please try again.");
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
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
