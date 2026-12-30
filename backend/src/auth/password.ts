import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const saltSize = 16;
const keySize = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(saltSize);
  const key = (await scrypt(password, salt, keySize)) as Buffer;

  return `scrypt:${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  const [algorithm, saltHex, keyHex] = storedHash.split(":");
  if (algorithm !== "scrypt" || !saltHex || !keyHex) return false;

  const salt = Buffer.from(saltHex, "hex");
  const expectedKey = Buffer.from(keyHex, "hex");
  if (salt.length !== saltSize || expectedKey.length !== keySize) return false;

  const actualKey = (await scrypt(password, salt, keySize)) as Buffer;
  return timingSafeEqual(actualKey, expectedKey);
}
