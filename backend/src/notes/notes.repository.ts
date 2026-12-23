import { prisma } from "../db/client.js";

export type NoteRecord = {
  id: string;
  userId: string | null;
  title: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
};

export type NoteFields = Pick<NoteRecord, "title" | "content">;
export type NoteChanges = Partial<NoteFields>;

export interface NotesRepository {
  list(userId: string): Promise<NoteRecord[]>;
  findById(id: string, userId: string): Promise<NoteRecord | null>;
  create(userId: string, input: NoteFields): Promise<NoteRecord>;
  update(
    id: string,
    userId: string,
    changes: NoteChanges,
  ): Promise<NoteRecord>;
  delete(id: string, userId: string): Promise<void>;
}

export const notesRepository: NotesRepository = {
  list: (userId) =>
    prisma.note.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
    }),
  findById: (id, userId) =>
    prisma.note.findFirst({ where: { id, userId } }),
  create: (userId, input) =>
    prisma.note.create({ data: { ...input, userId } }),
  update: (id, userId, changes) =>
    prisma.note.update({ where: { id, userId }, data: changes }),
  delete: async (id, userId) => {
    await prisma.note.delete({ where: { id, userId } });
  },
};
