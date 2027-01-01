'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildArgs, parseItems, explainFailure } = require('../src/downloader');

const opts = { ffmpeg: false, maxFileBytes: 50 * 1024 * 1024, maxDurationSec: 900, cookiesFile: '' };

test('URL is passed after "--" so it cannot be read as an option', () => {
  const args = buildArgs('https://youtu.be/x', '/tmp/out', opts);
  assert.deepEqual(args.slice(-2), ['--', 'https://youtu.be/x']);
  assert.ok(args.includes('--ignore-config'));
});

test('format choice depends on ffmpeg', () => {
  assert.equal(buildArgs('u', '/t', opts)[buildArgs('u', '/t', opts).indexOf('-f') + 1], 'b');
  const withFf = buildArgs('u', '/t', { ...opts, ffmpeg: '/usr/bin/ffmpeg' });
  assert.equal(withFf[withFf.indexOf('-f') + 1], 'bv*+ba/b');
  assert.ok(withFf.includes('--merge-output-format'));
});

test('cookies are only passed when configured', () => {
  assert.ok(!buildArgs('u', '/t', opts).includes('--cookies'));
  const args = buildArgs('u', '/t', { ...opts, cookiesFile: '/secure/c.txt' });
  assert.equal(args[args.indexOf('--cookies') + 1], '/secure/c.txt');
});

test('parses yt-dlp --print JSON lines and ignores noise', () => {
  const stdout = [
    'some log line',
    JSON.stringify({ filepath: '/t/01.mp4', ext: 'mp4', title: 'Clip', uploader: 'me', duration: 12.6, width: 720, height: 1280 }),
    JSON.stringify({ filepath: '/t/02.jpg', ext: 'jpg', title: 'Pic' }),
    JSON.stringify({ ext: 'mp4' }),
    '{broken json',
  ].join('\n');
  const items = parseItems(stdout);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], { path: '/t/01.mp4', type: 'video', title: 'Clip', uploader: 'me', duration: 13, width: 720, height: 1280 });
  assert.equal(items[1].type, 'photo');
});

test('maps yt-dlp errors to friendly messages', () => {
  assert.match(explainFailure("ERROR: [youtube] x: Sign in to confirm you're not a bot"), /temporarily restricting/);
  assert.match(explainFailure('ERROR: [Instagram] x: Requested content is not available, rate-limit reached or login required'), /private or requires sign-in/);
  assert.match(explainFailure('ERROR: [youtube] x: Video unavailable'), /could not be found/);
  assert.match(explainFailure('ERROR: [youtube] x: This video is unavailable'), /could not be found/);
  assert.match(explainFailure('ERROR: HTTP Error 429: Too Many Requests'), /limiting requests/);
  assert.match(explainFailure('ERROR: Unsupported URL: https://x'), /not supported/);
  assert.match(explainFailure('ERROR: [youtube] x: Requested format is not available'), /No compatible format/);
  assert.match(explainFailure('something odd'), /could not be completed/);
});

test('passes ffmpeg location and JS runtime when available', () => {
  const args = buildArgs('u', '/t', { ...opts, ffmpeg: '/opt/ffmpeg', jsRuntime: 'node:/usr/bin/node' });
  assert.equal(args[args.indexOf('--ffmpeg-location') + 1], '/opt/ffmpeg');
  assert.equal(args[args.indexOf('--js-runtimes') + 1], 'node:/usr/bin/node');
  assert.ok(!buildArgs('u', '/t', opts).includes('--js-runtimes'));
});
