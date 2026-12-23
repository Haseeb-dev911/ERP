import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./database/prisma";

const server = createApp().listen(env.PORT, () => console.log(`API listening on http://localhost:${env.PORT}`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => void prisma.$disconnect().then(() => process.exit(0))));
}
