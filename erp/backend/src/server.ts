import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./database/prisma";
import { cache } from "./infrastructure/cache/cache.service";

const server = createApp().listen(env.PORT, () => console.log(`API listening on http://localhost:${env.PORT}`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => void Promise.all([prisma.$disconnect(), cache.close()]).then(() => process.exit(0))));
}
