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
 */
export function createCache(url: string | undefined, prefix = `erp:${env.NODE_ENV}`) {
  const client = url
    ? createClient({ url, disableOfflineQueue: true, socket: { connectTimeout: 2000, reconnectStrategy: (tries) => Math.min(tries * 200, 5000) } })
    : null;
  let stale = true;
  let warned = false;
  client?.on("error", (err: Error) => {
    stale = true;
    if (!warned) console.warn(`Redis is unavailable, reading from the database: ${err.message}`);
    warned = true;
  });
  client?.on("ready", () => {
    stale = true;
    warned = false;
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
      if (!client?.isReady) return load();
      let full: string;
      try {
        await freshen();
        const [epoch, version] = await timed(client.mGet([`${prefix}:epoch`, `${prefix}:version:${scope}`]));
        full = `${prefix}:${epoch}:${scope}:${version ?? 0}:${key}`;
        const hit = await timed(client.get(full));
        if (hit !== null) return JSON.parse(hit) as T;
      } catch {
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
      if (client?.isOpen) await client.close().catch(() => client.destroy());
    },
  };
}

export const cache = createCache(env.REDIS_URL);

export const companyScope = (companyId: string) => `company:${companyId}`;
export const userScope = (userId: string) => `user:${userId}`;
/** Seconds. Writes invalidate at once; this only bounds changes made outside the API. */
export const TTL = { list: 600, rates: 3600 };
