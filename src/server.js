'use strict';

const express = require('express');
const { registerExpressWebhook } = require('node-telegram-bot-api');
const { loadConfig } = require('./config');
const { createDownloader } = require('./downloader');
const { createBot } = require('./bot');
const { logger } = require('./logger');

const WEBHOOK_PATH = '/telegram/webhook';

async function main() {
  const config = loadConfig();
  const downloader = createDownloader(config);
  const { bot, drain } = createBot(config, { downloader });

  logger.info(`yt-dlp: ${config.ytDlpPath} | ffmpeg: ${downloader.ffmpeg || 'not found (YouTube will not work)'} | JS runtime: ${downloader.jsRuntime || 'none (needs Node 20+)'}`);

  const app = express();
  app.disable('x-powered-by');
  app.get('/', (_req, res) => res.json({ status: 'ok', mode: config.webhookUrl ? 'webhook' : 'polling' }));
  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  if (config.webhookUrl) {
    registerExpressWebhook(bot, app, { path: WEBHOOK_PATH, secretToken: config.webhookSecret, fastAck: true });
  }

  const server = app.listen(config.port, () => {
    logger.info(`HTTP server listening on port ${config.port}`);
  });

  await bot.api.setMyCommands({
    commands: [
      { command: 'start', description: 'How to use the bot' },
      { command: 'help', description: 'Supported sites and limits' },
    ],
  }).catch((err) => logger.warn('setMyCommands failed:', err.message));

  let polling = null;
  if (config.webhookUrl) {
    await bot.api.setWebhook({
      url: `${config.webhookUrl}${WEBHOOK_PATH}`,
      secret_token: config.webhookSecret,
      allowed_updates: ['message'],
      drop_pending_updates: false,
    });
    logger.info(`Webhook set to ${config.webhookUrl}${WEBHOOK_PATH}`);
  } else {
    await bot.api.deleteWebhook({ drop_pending_updates: false });
    polling = bot.startPolling(undefined, { allowedUpdates: ['message'] });
    polling.catch((err) => {
      logger.error('Polling stopped:', err);
      process.exit(1);
    });
    logger.info('Polling for updates (WEBHOOK_URL not set)');
  }

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received; shutting down`);
    bot.stop();
    server.close();
    await drain(25_000);
    await polling?.catch(() => {});
    process.exit(0);
  }
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error('Failed to start:', err.message);
  process.exit(1);
});
