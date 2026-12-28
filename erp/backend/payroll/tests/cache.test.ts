import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import { expect, it, vi } from "vitest";
import { createCache } from "../../src/infrastructure/cache/cache.service";

/** Stands between the client and the real Redis, so outages can be staged without stopping it. */
async function proxy() {
  const redis = new URL(process.env.REDIS_URL!);
  const sockets: Socket[] = [];
  const state = { frozen: false };
  const server = createServer((down) => {
    const up = connect(Number(redis.port || 6379), redis.hostname);
    sockets.push(down, up);
    down.on("data", (d) => state.frozen || up.write(d));
    up.on("data", (d) => down.write(d));
    for (const s of [down, up]) s.on("error", () => {});
  });
  const listen = (port: number) => new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  await listen(0);
  const { port } = server.address() as AddressInfo;
  return {
    state,
    url: `redis://127.0.0.1:${port}${redis.pathname}`,
    stop: () => {
      sockets.splice(0).forEach((s) => s.destroy());
      return new Promise((r) => server.close(r));
    },
    start: () => listen(port),
  };
}

const elapsed = async (work: () => Promise<unknown>) => {
  const from = performance.now();
  await work();
  return performance.now() - from;
};

it("warns once per outage, keeps serving from the source and says when Redis is back", async (test) => {
  const line = await proxy();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  const cache = createCache(line.url, "erp:test:outage");
  try {
    await cache.ready();
    if (!cache.isUp()) return test.skip();

    await line.stop();
    await vi.waitFor(() => expect(cache.isUp()).toBe(false));
    expect(await cache.wrap("s", "k", 60, async () => "from source")).toBe("from source");
    await new Promise((r) => setTimeout(r, 1000)); // several failed reconnects
    expect(warn).toHaveBeenCalledTimes(1);

    await line.start();
    await vi.waitFor(() => expect(cache.isUp()).toBe(true), { timeout: 10_000 });
    expect(info).toHaveBeenCalledTimes(1);
  } finally {
    await cache.close();
    await line.stop();
    vi.restoreAllMocks();
  }
});

it("stops waiting for a Redis that no longer answers, and still shuts down", async (test) => {
  const line = await proxy();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const cache = createCache(line.url, "erp:test:frozen");
  try {
    await cache.ready();
    if (!cache.isUp()) return test.skip();

    line.state.frozen = true;
    const read = () => cache.wrap("s", "k", 60, async () => 1);
    await read(); // pays the timeout once
    expect(await elapsed(read)).toBeLessThan(200);
    expect(await elapsed(() => cache.close())).toBeLessThan(2000);
  } finally {
    await line.stop();
    vi.restoreAllMocks();
  }
});
