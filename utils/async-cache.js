"use strict";

// A small per-process cache. Invalidation during a read does not re-cache an old value.
function createAsyncCache(load, { ttl = 60_000, now = Date.now } = {}) {
  let value, expires = 0, pending, generation = 0;
  return {
    get() {
      if (value !== undefined && now() < expires) return Promise.resolve(value);
      if (pending) return pending;
      const thisGeneration = generation;
      const operation = Promise.resolve().then(load).then(next => {
        if (thisGeneration === generation) { value = next; expires = now() + ttl; }
        return next;
      }).finally(() => { if (pending === operation) pending = undefined; });
      pending = operation;
      return pending;
    },
    invalidate() { generation += 1; value = undefined; expires = 0; pending = undefined; }
  };
}
module.exports = { createAsyncCache };
