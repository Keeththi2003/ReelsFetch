'use strict';

const path = require('path');
const { Bot, TelegramApiError } = require('node-telegram-bot-api');
const { fromPath } = require('node-telegram-bot-api/node');
const { findSupportedUrl, extractUrls, cacheKey, PLATFORM_NAMES } = require('./urls');
const { DownloadError } = require('./downloader');
const { createRateLimiter, createSemaphore, createLru } = require('./limits');
const { logger } = require('./logger');

const CAPTION_MAX = 1024;
const CONTENT_TYPES = { mp4: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

function truncate(text, max) {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function buildCaption(item) {
  const title = (item.title || '').replace(/\s+/g, ' ').trim();
  if (!title) return undefined;
  const by = item.uploader && !title.includes(item.uploader) ? ` — ${item.uploader}` : '';
  return truncate(`${title}${by}`, 200);
}

function helpText(config) {
  const mb = Math.round(config.maxFileBytes / 1024 / 1024);
  const minutes = Math.floor(config.maxDurationSec / 60);
  return [
    'ReelsFetch downloads videos from Instagram, Facebook and YouTube.',
    '',
    'Send a link to a public video and the file will be returned in this chat.',
    '',
    'Supported links:',
    '- Instagram: reels, posts and IGTV',
    '- Facebook: videos, reels and fb.watch links',
    '- YouTube: videos and Shorts',
    '',
    `Limits: public content only, up to ${mb} MB${minutes > 0 ? ` and ${minutes} minutes` : ''} per video.`,
    '',
    `Source code: ${config.links.github}`,
    `Contact: ${config.links.linkedin}`,
  ].join('\n');
}

function sentMedia(message) {
  if (message.video) return { type: 'video', fileId: message.video.file_id };
  if (message.photo?.length) return { type: 'photo', fileId: message.photo[message.photo.length - 1].file_id };
  if (message.animation) return { type: 'video', fileId: message.animation.file_id };
  if (message.document) return { type: 'document', fileId: message.document.file_id };
  return null;
}

function createBot(config, { downloader, log = logger, botOptions = {} }) {
  const bot = new Bot(config.token, { apiRoot: config.apiRoot, ...botOptions });
  const limiter = createRateLimiter(config.rateLimit);
  const queue = createSemaphore(config.maxConcurrentDownloads);
  const cache = createLru(500);
  const busyUsers = new Set();
  const inFlight = new Set();

  async function sendItems(chatId, replyTo, items) {
    const reply_parameters = { message_id: replyTo, allow_sending_without_reply: true };

    if (items.length === 1) {
      const item = items[0];
      const caption = item.caption;
      if (item.type === 'photo') {
        const msg = await bot.api.sendPhoto({ chat_id: chatId, photo: item.media, caption, reply_parameters });
        return [msg];
      }
      if (item.type === 'document') {
        const msg = await bot.api.sendDocument({ chat_id: chatId, document: item.media, caption, reply_parameters });
        return [msg];
      }
      const msg = await bot.api.sendVideo({
        chat_id: chatId,
        video: item.media,
        caption,
        duration: item.duration,
        width: item.width,
        height: item.height,
        supports_streaming: true,
        reply_parameters,
      });
      return [msg];
    }

    const media = items.map((item, i) => ({
      type: item.type === 'photo' ? 'photo' : 'video',
      media: item.media,
      ...(i === 0 && item.caption ? { caption: item.caption } : {}),
      ...(item.type !== 'photo' ? { supports_streaming: true, duration: item.duration, width: item.width, height: item.height } : {}),
    }));
    return bot.api.sendMediaGroup({ chat_id: chatId, media, reply_parameters });
  }

  async function processLink({ chatId, messageId, userId, url, platform }) {
    const key = cacheKey(url);
    const cached = cache.get(key);
    if (cached) {
      try {
        await sendItems(chatId, messageId, cached.map((c) => ({ ...c, media: c.fileId })));
        return;
      } catch (err) {
        log.warn(`Cached send failed for ${key}; downloading again:`, err.message);
      }
    }

    const platformName = PLATFORM_NAMES[platform];
    const status = await bot.api.sendMessage({
      chat_id: chatId,
      text: queue.pending > 0
        ? `Your request is queued and will start shortly (${platformName}).`
        : `Downloading from ${platformName}...`,
      reply_parameters: { message_id: messageId, allow_sending_without_reply: true },
    });

    const setStatus = (text) => bot.api
      .editMessageText({ chat_id: chatId, message_id: status.message_id, text })
      .catch(() => {});

    try {
      const messages = await queue.run(async () => {
        await bot.api.sendChatAction({ chat_id: chatId, action: 'upload_video' }).catch(() => {});
        const { items, cleanup } = await downloader.download(url);
        try {
          await setStatus(`Uploading ${items.length > 1 ? `${items.length} files` : 'video'}...`);
          await bot.api.sendChatAction({ chat_id: chatId, action: items[0].type === 'photo' ? 'upload_photo' : 'upload_video' }).catch(() => {});

          const uploads = await Promise.all(items.map(async (item, i) => {
            const ext = path.extname(item.path).slice(1).toLowerCase();
            return {
              ...item,
              caption: i === 0 ? buildCaption(item) : undefined,
              media: await fromPath(item.path, {
                filename: `${platform}-${i + 1}.${ext}`,
                contentType: CONTENT_TYPES[ext] || 'application/octet-stream',
              }),
            };
          }));
          const sent = await sendItems(chatId, messageId, uploads);

          const media = sent.map(sentMedia);
          if (media.length && media.every(Boolean)) {
            cache.set(key, media.map((m, i) => ({ ...m, caption: uploads[i]?.caption, duration: uploads[i]?.duration, width: uploads[i]?.width, height: uploads[i]?.height })));
          }
          return sent;
        } finally {
          await cleanup();
        }
      });

      log.info(`Delivered ${messages.length} item(s) for ${key} (user ${userId})`);
      await bot.api.deleteMessage({ chat_id: chatId, message_id: status.message_id }).catch(() => {});
    } catch (err) {
      let text;
      if (err instanceof DownloadError) {
        text = `Download failed. ${err.userMessage}`;
        log.warn(`Download failed for ${url} (user ${userId}): ${err.detail || err.message}`);
      } else if (err instanceof TelegramApiError && err.errorCode === 413) {
        text = 'Download failed. The file exceeds the Telegram upload limit of 50 MB.';
      } else {
        text = 'An unexpected error occurred. Please try again later.';
        log.error(`Unexpected error for ${url} (user ${userId}):`, err);
      }
      await setStatus(text);
    }
  }

  function startJob(job) {
    busyUsers.add(job.userId);
    const p = processLink(job)
      .catch((err) => log.error('Job crashed:', err))
      .finally(() => {
        busyUsers.delete(job.userId);
        inFlight.delete(p);
      });
    inFlight.add(p);
  }

  bot.command(['start', 'help'], (ctx) => ctx.reply({
    text: helpText(config),
    link_preview_options: { is_disabled: true },
  }));

  bot.on('message', async (ctx) => {
    const msg = ctx.message;
    if (!msg || !msg.from || msg.from.is_bot) return;

    const text = msg.text ?? msg.caption ?? '';
    const entities = msg.entities ?? msg.caption_entities ?? [];
    const isPrivate = msg.chat.type === 'private';
    const found = findSupportedUrl(text, entities);

    if (!found) {
      if (!isPrivate) return;
      const hasLink = extractUrls(text, entities).length > 0;
      await ctx.reply({
        text: hasLink
          ? 'This website is not supported. Supported platforms: Instagram, Facebook and YouTube.'
          : 'Please send a link to an Instagram, Facebook or YouTube video. Use /help for more information.',
      });
      return;
    }

    const userId = msg.from.id;
    if (busyUsers.has(userId)) {
      await ctx.reply({ text: 'Your previous request is still being processed. Please wait until it completes.' });
      return;
    }
    const waitMs = limiter.take(userId);
    if (waitMs > 0) {
      await ctx.reply({ text: `Request limit reached. Please try again in ${Math.ceil(waitMs / 1000)} seconds.` });
      return;
    }

    // Not awaited: updates are processed sequentially, so a long download would block other users.
    startJob({ chatId: msg.chat.id, messageId: msg.message_id, userId, ...found });
  });

  bot.catch((err, ctx) => {
    log.error(`Update ${ctx?.update?.update_id} failed:`, err);
  });

  async function drain(timeoutMs) {
    if (inFlight.size === 0) return;
    log.info(`Waiting for ${inFlight.size} download(s) to finish`);
    await Promise.race([
      Promise.allSettled([...inFlight]),
      new Promise((r) => setTimeout(r, timeoutMs).unref()),
    ]);
  }

  return { bot, drain };
}

module.exports = { createBot, buildCaption, helpText };
