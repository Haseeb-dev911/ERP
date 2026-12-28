import type { PrismaPg } from "@prisma/adapter-pg";

/**
 * A transaction owns one connection, but Prisma asks for the relations of an `include` all at once,
 * which pg deprecates (an error in pg 9). This makes each transaction's queries wait their turn.
 * Queries outside a transaction still use the pool in parallel.
 *
 * Unreleased 7.11 builds of @prisma/adapter-pg do the same themselves: once a stable release has it,
 * upgrade, delete this file and keep payroll/tests/pg-concurrency.test.ts to prove it.
 */
export function serialiseTransactions(factory: PrismaPg): PrismaPg {
  const connect = factory.connect.bind(factory);
  factory.connect = async () => {
    const adapter = await connect();
    const startTransaction = adapter.startTransaction.bind(adapter);
    adapter.startTransaction = async (isolationLevel) => {
      const tx = await startTransaction(isolationLevel);
      let previous: Promise<unknown> = Promise.resolve();
      // A failed query rejects its own caller only; the next one still runs.
      const inTurn = <T>(work: () => Promise<T>) => {
        const result = previous.then(work);
        previous = result.catch(() => {});
        return result;
      };
      const queryRaw = tx.queryRaw.bind(tx);
      const executeRaw = tx.executeRaw.bind(tx);
      tx.queryRaw = (query) => inTurn(() => queryRaw(query));
      tx.executeRaw = (query) => inTurn(() => executeRaw(query));
      return tx;
    };
    return adapter;
  };
  return factory;
}
