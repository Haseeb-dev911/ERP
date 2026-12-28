import argon2 from "argon2";
import bcrypt from "bcryptjs";

const ROUNDS = process.env.NODE_ENV === "test" ? 10 : 12;
export const hashPassword = (password: string) => bcrypt.hash(password, ROUNDS);

/** Accounts created before the switch to bcrypt still hold argon2 hashes. */
export const isLegacyHash = (hash: string) => hash.startsWith("$argon2");
export const verifyPassword = (hash: string, password: string) =>
  isLegacyHash(hash) ? argon2.verify(hash, password) : bcrypt.compare(password, hash);
