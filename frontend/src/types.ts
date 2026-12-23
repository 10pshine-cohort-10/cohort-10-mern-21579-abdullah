export type AuthUser = {
  id: string;
  email: string;
};

export type Note = {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
};

export type NoteFields = Pick<Note, "title" | "content">;
