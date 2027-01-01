'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { detectPlatform, extractUrls, findSupportedUrl, cacheKey } = require('../src/urls');

test('detects supported platforms', () => {
  const cases = {
    'https://www.instagram.com/reel/C8abc123/': 'instagram',
    'https://instagram.com/p/C8abc123/?igsh=xyz': 'instagram',
    'https://www.facebook.com/watch/?v=1234567890': 'facebook',
    'https://m.facebook.com/reel/987654321': 'facebook',
    'https://fb.watch/abcDEF/': 'facebook',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ': 'youtube',
    'https://youtu.be/dQw4w9WgXcQ?si=abc': 'youtube',
    'https://youtube.com/shorts/abcdefghijk': 'youtube',
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ': 'youtube',
  };
  for (const [url, platform] of Object.entries(cases)) {
    assert.equal(detectPlatform(url), platform, url);
  }
});

test('rejects look-alike and unsupported URLs', () => {
  for (const url of [
    'http://evil.com/?instagram.com',
    'https://instagram.com.evil.com/reel/x',
    'https://notyoutube.com/watch?v=x',
    'https://user:pass@instagram.com/reel/x',
    'ftp://instagram.com/reel/x',
    'javascript:alert(1)',
    'not a url',
    'https://tiktok.com/@a/video/1',
  ]) {
    assert.equal(detectPlatform(url), null, url);
  }
});

test('extracts URLs from Telegram entities, including hidden text links', () => {
  const text = 'look at this video please';
  const entities = [{ type: 'text_link', offset: 8, length: 10, url: 'https://youtu.be/abc12345678' }];
  assert.deepEqual(extractUrls(text, entities), ['https://youtu.be/abc12345678']);
});

test('extracts URLs by offset and adds a scheme when missing', () => {
  const text = 'check instagram.com/reel/abc now';
  const entities = [{ type: 'url', offset: 6, length: 22 }];
  assert.deepEqual(extractUrls(text, entities), ['https://instagram.com/reel/abc']);
});

test('falls back to regex and strips trailing punctuation', () => {
  assert.deepEqual(
    extractUrls('wow (https://www.instagram.com/reel/abc/).'),
    ['https://www.instagram.com/reel/abc/'],
  );
});

test('finds the first supported link among several', () => {
  const found = findSupportedUrl('https://example.com and https://fb.watch/xyz/');
  assert.deepEqual(found, { url: 'https://fb.watch/xyz/', platform: 'facebook' });
  assert.equal(findSupportedUrl('hello there'), null);
});

test('cache keys ignore tracking parameters', () => {
  assert.equal(cacheKey('https://youtu.be/dQw4w9WgXcQ?si=abc'), 'youtube:dQw4w9WgXcQ');
  assert.equal(cacheKey('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10'), 'youtube:dQw4w9WgXcQ');
  assert.equal(cacheKey('https://youtube.com/shorts/abcdefghijk?feature=share'), 'youtube:abcdefghijk');
  assert.equal(
    cacheKey('https://www.instagram.com/reel/C8abc/?igsh=1'),
    cacheKey('https://instagram.com/reel/C8abc'),
  );
  assert.equal(cacheKey('https://www.facebook.com/watch/?v=123&ref=share'), 'facebook:facebook.com/watch?v=123');
});
