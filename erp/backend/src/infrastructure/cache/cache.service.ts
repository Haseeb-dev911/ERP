import { createClient } from "redis";
import { env } from "../../config/env";

/**
 * The one place that talks to Redis. The database stays the source of truth: without a URL, or
 * while Redis is down or slow, every read goes to the database and nothing fails.
 *
 * Entries live under `<prefix>:<epoch>:<scope>:<version>:<key>`. A write bumps the scope's version,
 * so a reader that loaded old data a moment earlier stores it under a key nobody reads again. The
 * epoch is bumped after every (re)connect, because writes made while Redis was unreachable could
 * not bump their version.
 *
 * A Redis that stays connected but stops answering costs one request 500 ms, after which reads
 * leave it alone for a few seconds instead of every request waiting.
 */
export function createCache(url: string | undefined, prefix = `erp:${env.NODE_ENV}`) {
  const client = url
    ? createClient({ url, disableOfflineQueue: true, socket: { connectTimeout: 2000, reconnectStrategy: (tries) => Math.min(tries * 200, 5000) } })
    : null;
  let stale = true;
  let warned = false;
  let skipReadsUntil = 0;
  /** One warning per outage, and one line when it ends. Only the host is printed: the URL may hold a password. */
  const down = (err: Error) => {
    if (!warned) {
      console.warn(
        `Redis is unavailable at ${new URL(url!).host} (${err.message}). Reading from the database and retrying in the background; ` +
          "check that Redis is running (docker compose up -d, or the Memurai service on Windows)."
      );
    }
    warned = true;
  };
  const up = () => {
    if (warned) console.info("Redis is available again.");
    warned = false;
  };
  client?.on("error", (err: Error) => {
    stale = true;
    down(err);
  });
  client?.on("ready", () => {
    stale = true;
    skipReadsUntil = 0;
    up();
  });
  const connected = client?.connect().then(() => {}, () => {});

  // A hung Redis must not hang the request.
  const timed = <T>(work: Promise<T>) => new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Redis timed out.")), 500);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });

  /** Commands on one connection run in order, so anything sent after this sees the new epoch. */
  async function freshen() {
    if (!stale) return;
    stale = false;
    await timed(client!.incr(`${prefix}:epoch`)).catch((err: unknown) => {
      stale = true;
      throw err;
    });
  }

  return {
    /** Resolves when the first connection attempt has succeeded or failed. */
    ready: () => Promise.race([connected, new Promise((r) => setTimeout(r, 2500))]),
    isUp: () => !!client?.isReady,

    async wrap<T>(scope: string, key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
      if (!client?.isReady || Date.now() < skipReadsUntil) return load();
      let full: string;
      try {
        await freshen();
        const [epoch, version] = await timed(client.mGet([`${prefix}:epoch`, `${prefix}:version:${scope}`]));
        full = `${prefix}:${epoch}:${scope}:${version ?? 0}:${key}`;
        const hit = await timed(client.get(full));
        up();
        if (hit !== null) return JSON.parse(hit) as T;
      } catch (err) {
        skipReadsUntil = Date.now() + 5000;
        down(err as Error);
        return load();
      }
      const value = await load();
      client.set(full, JSON.stringify(value), { expiration: { type: "EX", value: ttlSeconds } }).catch(() => {});
      return value;
    },

    /** Forgets everything cached for a scope. Call after the write has committed. */
    async invalidate(scope: string) {
      if (!client?.isReady) {
        stale = true;
        return;
      }
      await timed(client.incr(`${prefix}:version:${scope}`)).catch(() => {
        stale = true;
      });
    },

    async close() {
      if (!client?.isOpen) return;
      // A graceful close waits for Redis to answer, which would stop the server from shutting down.
      if (!client.isReady) return client.destroy();
      await timed(client.close()).catch(() => client.destroy());
    },
  };
}

export const cache = createCache(env.REDIS_URL);

export const companyScope = (companyId: string) => `company:${companyId}`;
export const userScope = (userId: string) => `user:${userId}`;
/** Seconds. Writes invalidate at once; this only bounds changes made outside the API. */
export const TTL = { list: 600, rates: 3600 };
