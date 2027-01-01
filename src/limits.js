'use strict';

function createRateLimiter({ max, windowMs }, now = Date.now) {
  const hits = new Map();

  function prune(t) {
    for (const [key, times] of hits) {
      const fresh = times.filter((x) => t - x < windowMs);
      if (fresh.length) hits.set(key, fresh);
      else hits.delete(key);
    }
  }

  let lastPrune = 0;
  return {
    take(key) {
      const t = now();
      if (t - lastPrune > windowMs) {
        prune(t);
        lastPrune = t;
      }
      const times = (hits.get(key) || []).filter((x) => t - x < windowMs);
      if (times.length >= max) {
        hits.set(key, times);
        return windowMs - (t - times[0]);
      }
      times.push(t);
      hits.set(key, times);
      return 0;
    },
  };
}

function createSemaphore(limit) {
  let active = 0;
  const queue = [];

  function next() {
    if (active >= limit || queue.length === 0) return;
    active += 1;
    const { fn, resolve, reject } = queue.shift();
    Promise.resolve()
      .then(fn)
      .then(resolve, reject)
      .finally(() => {
        active -= 1;
        next();
      });
  }

  return {
    run(fn) {
      return new Promise((resolve, reject) => {
        queue.push({ fn, resolve, reject });
        next();
      });
    },
    get pending() {
      return queue.length;
    },
  };
}

function createLru(max) {
  const map = new Map();
  return {
    get(key) {
      if (!map.has(key)) return undefined;
      const value = map.get(key);
      map.delete(key);
      map.set(key, value);
      return value;
    },
    set(key, value) {
      map.delete(key);
      map.set(key, value);
      if (map.size > max) map.delete(map.keys().next().value);
    },
    has: (key) => map.has(key),
    get size() {
      return map.size;
    },
  };
}

module.exports = { createRateLimiter, createSemaphore, createLru };
