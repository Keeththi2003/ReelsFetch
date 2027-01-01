'use strict';

const { spawn, spawnSync } = require('child_process');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);
const MAX_ITEMS = 10;

class DownloadError extends Error {
  constructor(userMessage, detail) {
    super(userMessage);
    this.name = 'DownloadError';
    this.userMessage = userMessage;
    this.detail = detail;
  }
}

const ERROR_PATTERNS = [
  [/sign in to confirm|not a bot/i, 'YouTube is temporarily restricting requests from this server. Please try again later.'],
  [/private|login required|log in|requested content is not available|cookies/i,
    'This content is private or requires sign-in.'],
  [/age[- ]restricted|confirm your age/i, 'This video is age-restricted.'],
  [/HTTP Error 429|too many requests|rate[- ]limit/i, 'The platform is limiting requests at the moment. Please try again in a few minutes.'],
  [/requested format is not available/i, 'No compatible format is available for this video.'],
  [/unavailable|not available|removed|does not exist|HTTP Error 404|no video/i,
    'The video could not be found. It may have been removed, or the post may not contain a video.'],
  [/unsupported url/i, 'This link type is not supported. Please send a link to a single video, reel or post.'],
  [/is live|live event|premieres? in/i, 'Live streams and premieres cannot be downloaded.'],
];

function explainFailure(stderr) {
  for (const [re, message] of ERROR_PATTERNS) {
    if (re.test(stderr)) return message;
  }
  return 'The download could not be completed. Please try again later.';
}

function works(bin) {
  try {
    return spawnSync(bin, ['-version'], { stdio: 'ignore', timeout: 10_000 }).status === 0;
  } catch {
    return false;
  }
}

function findFfmpeg() {
  const candidates = [process.env.FFMPEG_PATH];
  try {
    candidates.push(require('ffmpeg-static'));
  } catch {
    /* ffmpeg-static not installed */
  }
  candidates.push('ffmpeg');
  return candidates.find((bin) => bin && works(bin)) || null;
}

const NODE_JS_RUNTIME = Number(process.versions.node.split('.')[0]) >= 20 ? `node:${process.execPath}` : null;

function buildArgs(url, outDir, opts) {
  const args = [
    '--ignore-config',
    '--no-warnings',
    '--no-progress',
    '--no-playlist',
    '--playlist-items', `1:${MAX_ITEMS}`,
    '--restrict-filenames',
    '--no-mtime',
    '--max-filesize', String(opts.maxFileBytes),
    '--match-filter', `!is_live & duration <=? ${opts.maxDurationSec}`,
    '--socket-timeout', '30',
    '--retries', '3',
    '-o', path.join(outDir, '%(autonumber)02d.%(ext)s'),
    '--no-simulate',
    '--print', 'after_move:%(.{filepath,ext,title,uploader,duration,width,height})j',
  ];

  if (opts.ffmpeg) {
    args.push(
      '--ffmpeg-location', opts.ffmpeg,
      '-f', 'bv*+ba/b',
      '-S', 'res:720,vcodec:h264,ext:mp4:m4a',
      '--merge-output-format', 'mp4',
    );
  } else {
    args.push('-f', 'b', '-S', 'res:720,vcodec:h264,ext:mp4');
  }

  if (opts.jsRuntime) args.push('--js-runtimes', opts.jsRuntime);
  if (opts.cookiesFile) args.push('--cookies', opts.cookiesFile);

  args.push('--', url); // "--" prevents the URL from being parsed as an option
  return args;
}

function parseItems(stdout) {
  const items = [];
  for (const line of stdout.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) continue;
    try {
      const info = JSON.parse(trimmed);
      if (!info.filepath) continue;
      items.push({
        path: info.filepath,
        type: IMAGE_EXTS.has(String(info.ext).toLowerCase()) ? 'photo' : 'video',
        title: info.title || '',
        uploader: info.uploader || '',
        duration: Number.isFinite(info.duration) ? Math.round(info.duration) : undefined,
        width: Number.isFinite(info.width) ? info.width : undefined,
        height: Number.isFinite(info.height) ? info.height : undefined,
      });
    } catch {
      /* not a JSON line */
    }
  }
  return items;
}

function run(bin, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      reject(err);
      return;
    }
    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => {
      stderr += d;
      if (stderr.length > 64 * 1024) stderr = stderr.slice(-32 * 1024);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

function createDownloader(config) {
  const ffmpeg = findFfmpeg();
  const opts = {
    ffmpeg,
    jsRuntime: NODE_JS_RUNTIME,
    maxFileBytes: config.maxFileBytes,
    maxDurationSec: config.maxDurationSec,
    cookiesFile: config.cookiesFile,
  };

  async function download(url) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'reelsfetch-'));
    const cleanup = () => fs.rm(dir, { recursive: true, force: true }).catch(() => {});

    try {
      let result;
      try {
        result = await run(config.ytDlpPath, buildArgs(url, dir, opts), config.downloadTimeoutMs);
      } catch (err) {
        if (err.code === 'ENOENT') {
          throw new DownloadError('The service is temporarily unavailable. Please try again later.', `yt-dlp not found at ${config.ytDlpPath}`);
        }
        throw err;
      }

      if (result.timedOut) {
        throw new DownloadError('The download timed out. Please try again or send a shorter video.', 'timeout');
      }

      const items = parseItems(result.stdout);
      if (items.length === 0) {
        if (result.code !== 0) {
          throw new DownloadError(explainFailure(result.stderr), result.stderr.trim());
        }
        // yt-dlp skips files rejected by --max-filesize / --match-filter without an error.
        const mb = Math.round(config.maxFileBytes / 1024 / 1024);
        const secs = config.maxDurationSec;
        const limit = secs % 60 === 0 ? `${secs / 60} minutes` : `${secs} seconds`;
        throw new DownloadError(
          `Videos must be under ${mb} MB and ${limit} long. Live streams are not supported.`,
          'filtered',
        );
      }

      const sized = [];
      for (const item of items) {
        const { size } = await fs.stat(item.path);
        if (size <= config.maxFileBytes) sized.push({ ...item, size });
      }
      if (sized.length === 0) {
        throw new DownloadError(
          `The video exceeds the ${Math.round(config.maxFileBytes / 1024 / 1024)} MB upload limit.`,
          'too large',
        );
      }

      return { items: sized, cleanup };
    } catch (err) {
      await cleanup();
      throw err;
    }
  }

  return { download, ffmpeg, jsRuntime: NODE_JS_RUNTIME };
}

module.exports = { createDownloader, DownloadError, explainFailure, buildArgs, parseItems };
