import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

export const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("hex");
export const numericOtp = (digits = 6) => String(randomInt(0, 10 ** digits)).padStart(digits, "0");
export function timingSafeCompare(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
