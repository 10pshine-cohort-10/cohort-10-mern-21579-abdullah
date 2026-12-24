import { prisma } from "../db/client.js";

export type NoteRecord = {
  id: string;
  title: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
};

export type NoteFields = Pick<NoteRecord, "title" | "content">;
export type NoteChanges = Partial<NoteFields>;

export interface NotesRepository {
  list(): Promise<NoteRecord[]>;
  findById(id: string): Promise<NoteRecord | null>;
  create(input: NoteFields): Promise<NoteRecord>;
  update(id: string, changes: NoteChanges): Promise<NoteRecord>;
  delete(id: string): Promise<void>;
}

export const notesRepository: NotesRepository = {
  list: () =>
    prisma.note.findMany({
      orderBy: { updatedAt: "desc" },
    }),
  findById: (id) => prisma.note.findUnique({ where: { id } }),
  create: (input) => prisma.note.create({ data: input }),
  update: (id, changes) => prisma.note.update({ where: { id }, data: changes }),
  delete: async (id) => {
    await prisma.note.delete({ where: { id } });
  },
};
