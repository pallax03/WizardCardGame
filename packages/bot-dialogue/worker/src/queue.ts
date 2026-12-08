export type KeyedQueue = {
  enqueue(key: string, task: () => Promise<void>): Promise<void>;
};

/**
 * Serializes async tasks per key in FIFO order.
 */
export function createKeyedQueue(): KeyedQueue {
  // IMPORTANT: single-replica FIFO queue;
  // use Redis CAS/lock only if replicas > 1
  const tails = new Map<string, Promise<void>>();

  return {
    enqueue(key, task) {
      const prev = tails.get(key) ?? Promise.resolve();
      const next = prev.then(task, task);
      tails.set(key, next);
      return next.finally(() => {
        if (tails.get(key) === next) {
          tails.delete(key);
        }
      });
    },
  };
}
