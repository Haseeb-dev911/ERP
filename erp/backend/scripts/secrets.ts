import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

// Fills only EMPTY signing secrets in .env. Values are never printed.
let text = readFileSync(".env", "utf8");
for (const key of ["JWT_ACCESS_SECRET", "CSRF_SECRET"]) {
  const empty = new RegExp(`^${key}=[ \\t]*(\\r?)$`, "m");
  if (empty.test(text)) {
    text = text.replace(empty, `${key}=${randomBytes(48).toString("hex")}$1`);
    console.log(`${key}: generated`);
  } else console.log(`${key}: already set, left unchanged`);
}
writeFileSync(".env", text);
