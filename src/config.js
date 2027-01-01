'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

function int(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  return n;
}

function defaultYtDlpPath() {
  const local = path.join(__dirname, '..', 'bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
  return fs.existsSync(local) ? local : 'yt-dlp';
}

function loadConfig() {
  const token = process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error('BOT_TOKEN is not set. Copy .env.example to .env and add your token from @BotFather.');
  }

  const webhookUrl = (process.env.WEBHOOK_URL || '').replace(/\/+$/, '');
  if (webhookUrl && !webhookUrl.startsWith('https://')) {
    throw new Error('WEBHOOK_URL must start with https:// (Telegram only calls HTTPS webhooks).');
  }

  const cookiesFile = process.env.YTDLP_COOKIES_FILE || '';
  if (cookiesFile && !fs.existsSync(cookiesFile)) {
    throw new Error(`YTDLP_COOKIES_FILE points to a missing file: ${cookiesFile}`);
  }

  return {
    token,
    port: int('X_ZOHO_CATALYST_LISTEN_PORT', 0) || int('PORT', 4000),
    webhookUrl,
    apiRoot: process.env.TELEGRAM_API_ROOT || undefined,
    webhookSecret: process.env.WEBHOOK_SECRET || crypto.randomBytes(32).toString('hex'),
    ytDlpPath: process.env.YTDLP_PATH || defaultYtDlpPath(),
    cookiesFile,
    maxFileBytes: int('MAX_FILE_MB', 50) * 1024 * 1024,
    maxDurationSec: int('MAX_DURATION_SEC', 900),
    downloadTimeoutMs: int('DOWNLOAD_TIMEOUT_SEC', 180) * 1000,
    maxConcurrentDownloads: int('MAX_CONCURRENT_DOWNLOADS', 2),
    rateLimit: {
      max: int('RATE_LIMIT_MAX', 5),
      windowMs: int('RATE_LIMIT_WINDOW_SEC', 60) * 1000,
    },
    links: {
      github: process.env.GITHUB_URL || 'https://github.com/Keeththi2003/ReelsFetch',
      linkedin: process.env.LINKEDIN_URL || 'https://www.linkedin.com/in/k-keeththigan/',
    },
  };
}

module.exports = { loadConfig };
