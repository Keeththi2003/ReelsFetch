'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRateLimiter, createSemaphore, createLru } = require('../src/limits');

test('rate limiter allows max hits per window, then reports the wait', () => {
  let now = 0;
  const rl = createRateLimiter({ max: 2, windowMs: 1000 }, () => now);
  assert.equal(rl.take('a'), 0);
  assert.equal(rl.take('a'), 0);
  now = 400;
  assert.equal(rl.take('a'), 600);
  assert.equal(rl.take('b'), 0, 'other users are unaffected');
  now = 1001;
  assert.equal(rl.take('a'), 0);
});

test('semaphore never runs more than the limit at once', async () => {
  const sem = createSemaphore(2);
  let active = 0;
  let peak = 0;
  const job = () => sem.run(async () => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 10));
    active -= 1;
  });
  await Promise.all([job(), job(), job(), job(), job()]);
  assert.equal(peak, 2);
});

test('semaphore passes through rejections and keeps going', async () => {
  const sem = createSemaphore(1);
  await assert.rejects(sem.run(async () => { throw new Error('boom'); }), /boom/);
  assert.equal(await sem.run(async () => 42), 42);
});

test('LRU evicts the least recently used entry', () => {
  const lru = createLru(2);
  lru.set('a', 1);
  lru.set('b', 2);
  lru.get('a');
  lru.set('c', 3);
  assert.equal(lru.has('b'), false);
  assert.equal(lru.get('a'), 1);
  assert.equal(lru.get('c'), 3);
});
