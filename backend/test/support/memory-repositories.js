import { randomUUID } from "node:crypto";

export function createMemoryRepositories() {
  const users = [];
  const sessions = new Map();
  const notes = [];

  const authRepository = {
    findUserByEmail: async (email) =>
      users.find((user) => user.email === email) ?? null,
    createUser: async (email, passwordHash) => {
      const user = {
        id: randomUUID(),
        email,
        passwordHash,
        createdAt: new Date(),
      };
      users.push(user);
      return user;
    },
    createSession: async (userId, tokenHash, expiresAt) => {
      sessions.set(tokenHash, { userId, expiresAt });
    },
    findSession: async (tokenHash) => {
      const stored = sessions.get(tokenHash);
      if (!stored || stored.expiresAt <= new Date()) return null;

      const user = users.find((item) => item.id === stored.userId);
      return user ? { user: { id: user.id, email: user.email } } : null;
    },
    deleteSession: async (tokenHash) => {
      sessions.delete(tokenHash);
    },
  };

  const notesRepository = {
    list: async (userId) =>
      notes
        .filter((note) => note.userId === userId)
        .sort(
          (left, right) => right.updatedAt.getTime() - left.updatedAt.getTime(),
        ),
    findById: async (id, userId) =>
      notes.find((note) => note.id === id && note.userId === userId) ?? null,
    create: async (userId, fields) => {
      const now = new Date();
      const note = {
        id: randomUUID(),
        userId,
        ...fields,
        createdAt: now,
        updatedAt: now,
      };
      notes.push(note);
      return note;
    },
    update: async (id, userId, changes) => {
      const note = notes.find(
        (item) => item.id === id && item.userId === userId,
      );
      if (!note) throw new Error("Test note was not found.");
      Object.assign(note, changes, { updatedAt: new Date() });
      return note;
    },
    delete: async (id, userId) => {
      const index = notes.findIndex(
        (note) => note.id === id && note.userId === userId,
      );
      if (index === -1) throw new Error("Test note was not found.");
      notes.splice(index, 1);
    },
  };

  return { authRepository, notesRepository };
}
