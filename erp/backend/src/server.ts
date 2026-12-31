import { startReminders } from "../hr/src/modules/notifications/reminders";
import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./database/prisma";
import { cache } from "./infrastructure/cache/cache.service";

// Express 5 hands a listen failure (such as a port in use) to this callback.
const server = createApp().listen(env.PORT, (error?: Error) => {
  if (error) {
    console.error(`API could not start on port ${env.PORT}: ${error.message}`);
    process.exit(1);
  }
  console.log(`API listening on http://localhost:${env.PORT}`);
  startReminders();
});

let closing = false;
/** Finishes the requests in flight, then lets go of the database and Redis. */
function shutdown(code: number) {
  if (closing) return;
  closing = true;
  // A stuck request or connection must not keep the process alive for ever.
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(() => void Promise.allSettled([prisma.$disconnect(), cache.close()]).then(() => process.exit(code)));
}

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => shutdown(0));
// The process state can no longer be trusted: record why, then stop.
for (const event of ["uncaughtException", "unhandledRejection"]) {
  process.on(event, (reason: unknown) => {
    console.error(`[FATAL] ${event}:`, reason);
    shutdown(1);
  });
}
