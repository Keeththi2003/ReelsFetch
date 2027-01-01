<div align="center">

# ReelsFetch

**A Telegram bot that downloads videos from Instagram, Facebook and YouTube.**

[![Version](https://img.shields.io/github/v/tag/Keeththi2003/ReelsFetch?sort=semver&label=version)](https://github.com/Keeththi2003/ReelsFetch/tags)
[![CI](https://github.com/Keeththi2003/ReelsFetch/actions/workflows/ci.yml/badge.svg)](https://github.com/Keeththi2003/ReelsFetch/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![yt-dlp](https://img.shields.io/badge/powered%20by-yt--dlp-red)](https://github.com/yt-dlp/yt-dlp)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)](Dockerfile)
[![Telegram](https://img.shields.io/badge/Telegram-@ReelFetchBot-26A5E4?logo=telegram&logoColor=white)](https://t.me/ReelFetchBot)

[Try the bot](https://t.me/ReelFetchBot) · [Report a bug](https://github.com/Keeththi2003/ReelsFetch/issues) · [Request a feature](https://github.com/Keeththi2003/ReelsFetch/issues)

</div>

---

## Overview

ReelsFetch lets users download public videos by sending a link to a Telegram bot. The bot downloads the media with [yt-dlp](https://github.com/yt-dlp/yt-dlp), then sends the file back to the chat as a reply to the original message.

## Features

- **Multi-platform:** Instagram, Facebook and YouTube from one bot.
- **Albums:** carousels are sent as a Telegram media group.
- **Smart link parsing:** finds links in text, captions and hidden text links. Look-alike domains are rejected.
- **Progress feedback:** status messages while the download and upload run.
- **Caching:** links that were already delivered are re-sent instantly, without downloading again.
- **Abuse protection:** per-user rate limiting and a global download queue.
- **Secure webhooks:** every update is verified against a secret token.
- **Self-contained:** `npm install` provides yt-dlp and ffmpeg, so no system packages are needed.

## Supported Platforms

| Platform  | Content                                |
| --------- | -------------------------------------- |
| Instagram | Reels, posts, IGTV, carousels          |
| Facebook  | Videos, reels, `fb.watch` links        |
| YouTube   | Videos, Shorts                         |

Videos are delivered as MP4 at up to 720p, within Telegram's 50 MB upload limit for bots.

## Architecture

```
Telegram --> server.js --> bot.js --> urls.js        (link detection)
                             |
                             +------> downloader.js  (yt-dlp, ffmpeg)
                             |
                             +------> Telegram upload, file_id cache
```

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org) 20 or newer
- A bot token from [@BotFather](https://t.me/BotFather)

### Installation

```bash
git clone https://github.com/Keeththi2003/ReelsFetch.git
cd ReelsFetch
npm install
cp .env.example .env
```

Set `BOT_TOKEN` in `.env`. The other available options are listed in [.env.example](.env.example).

### Usage

```bash
npm start
```

Without `WEBHOOK_URL`, the bot uses long polling, which needs no public URL. To use webhooks, set `WEBHOOK_URL` to the server's public HTTPS address.

## Deployment

Build and run the bot with Docker:

```bash
docker build -t reelsfetch .
docker run -d --restart unless-stopped --env-file .env reelsfetch
```

The bot needs a long-running server. It is not designed for serverless functions.

## Project Structure

```
src/
├── server.js       HTTP server, webhook and polling setup
├── bot.js          Telegram handlers and caching
├── downloader.js   yt-dlp integration and error handling
├── urls.js         Link extraction and platform detection
├── limits.js       Rate limiter, queue and LRU cache
├── config.js       Environment configuration
└── logger.js       Logging
```

## Testing

```bash
npm test
```

## Contributing

Contributions are welcome. Fork the repository, create a branch, make sure `npm test` passes, and open a pull request. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org).

## Disclaimer

This project is intended for downloading content you have the right to use. Respect content creators and the terms of service of each platform.

## License

Distributed under the MIT License. See [LICENSE](LICENSE) for details.
