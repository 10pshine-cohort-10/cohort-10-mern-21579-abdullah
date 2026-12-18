import { prisma } from "../db/client.js";

export type PublicUser = {
  id: string;
  email: string;
};

export type UserRecord = PublicUser & {
  passwordHash: string;
  createdAt: Date;
};

export type SessionRecord = {
  user: PublicUser;
};

export interface AuthRepository {
  findUserByEmail(email: string): Promise<UserRecord | null>;
  createUser(email: string, passwordHash: string): Promise<UserRecord>;
  createSession(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void>;
  findSession(tokenHash: string): Promise<SessionRecord | null>;
  deleteSession(tokenHash: string): Promise<void>;
}

export const authRepository: AuthRepository = {
  findUserByEmail: (email) => prisma.user.findUnique({ where: { email } }),
  createUser: (email, passwordHash) =>
    prisma.user.create({
      data: { email, passwordHash },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        createdAt: true,
      },
    }),
  createSession: async (userId, tokenHash, expiresAt) => {
    await prisma.session.create({
      data: { userId, tokenHash, expiresAt },
    });
  },
  findSession: async (tokenHash) => {
    const session = await prisma.session.findFirst({
      where: { tokenHash, expiresAt: { gt: new Date() } },
      select: { user: { select: { id: true, email: true } } },
    });

    return session;
  },
  deleteSession: async (tokenHash) => {
    await prisma.session.deleteMany({ where: { tokenHash } });
  },
};
