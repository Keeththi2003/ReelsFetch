# 📥 ReelsFetch: Telegram video downloader bot

ReelsFetch is a Telegram bot that downloads videos from **Instagram**, **Facebook** and **YouTube**. Send it a link and it sends the video back in the chat.

Try it: [@ReelFetchBot](https://t.me/ReelFetchBot)

## ✨ Features

- **Instagram:** reels, posts, IGTV, and carousels (up to 10 items, sent as an album)
- **Facebook:** videos, reels and `fb.watch` links
- **YouTube:** videos and Shorts (720p or lower, so files stay under Telegram's limit)
- Finds links anywhere in a message, including hidden text links and captions
- Sends each video as a reply, with a live status message (`⏳ Downloading…` → `📤 Uploading…`)
- Remembers videos it already sent, so the same link is sent again instantly without re-downloading
- Clear error messages: private post, too large, removed, rate-limited
- Rate limits per user and a download queue, so one user can't overload the server
- Webhook mode with secret-token checking for production, or long polling for local development

## 🧱 How it works

```
Telegram ──► src/server.js (Express: webhook or polling)
                 │
                 ▼
             src/bot.js ──► src/urls.js        (find + validate link)
                 │
                 ▼
             src/downloader.js ──► yt-dlp (+ ffmpeg) ──► temp file ──► Telegram upload
```

Downloads use [yt-dlp](https://github.com/yt-dlp/yt-dlp), an open-source downloader. `npm install` fetches the standalone yt-dlp binary into `./bin` and an ffmpeg binary through `ffmpeg-static`. You don't need to install Python.

## 🔧 Setup

Requirements: **Node.js 20 or newer**. Node 18 runs the bot, but YouTube needs Node 20+ for yt-dlp's JavaScript runtime.

```bash
git clone https://github.com/Keeththi2003/ReelsFetch.git
cd ReelsFetch
npm install
cp .env.example .env   # then put your BOT_TOKEN in .env
npm start
```

If `WEBHOOK_URL` is empty, the bot uses long polling. That works on any machine, with no public URL needed.

### Configuration (`.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `BOT_TOKEN` | required | Token from [@BotFather](https://t.me/BotFather) |
| `WEBHOOK_URL` | empty (polling) | Public `https://` base URL. The bot registers `/telegram/webhook` under it. |
| `WEBHOOK_SECRET` | random per start | Secret Telegram sends with every update |
| `PORT` | `4000` | HTTP port (Catalyst's `X_ZOHO_CATALYST_LISTEN_PORT` is used first) |
| `YTDLP_PATH` | `./bin/yt-dlp` | Use a different yt-dlp |
| `FFMPEG_PATH` | ffmpeg-static | Use a different ffmpeg |
| `YTDLP_COOKIES_FILE` | empty | Cookies file for login-walled content (use a throwaway account) |
| `MAX_FILE_MB` | `50` | Upload limit (Telegram's bot limit is 50 MB) |
| `TELEGRAM_API_ROOT` | `https://api.telegram.org` | Point at a [self-hosted Bot API server](https://github.com/tdlib/telegram-bot-api) to send files up to 2 GB |
| `MAX_DURATION_SEC` | `900` | Skip videos longer than this |
| `DOWNLOAD_TIMEOUT_SEC` | `180` | Kill downloads that take longer than this |
| `MAX_CONCURRENT_DOWNLOADS` | `2` | Downloads running at once |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_SEC` | `5` / `60` | Links per user per window |

## 🚀 Deploy

**Docker (any VPS, Railway, Render, Fly.io):**

```bash
docker build -t reelsfetch .
docker run -d --env-file .env -p 4000:4000 reelsfetch
```

**Zoho Catalyst AppSail:** run `npm install` on Linux x64 first, so `bin/yt-dlp` and the ffmpeg binary match the server, then run `catalyst deploy`. Set `BOT_TOKEN` and `WEBHOOK_URL` (your AppSail URL) in the AppSail environment variables.

> The bot needs a long-running server. It doesn't fit serverless functions such as Vercel, because downloads take longer than their time limits and need a writable disk.

## 🛠️ Maintenance

Sites change often, and yt-dlp ships fixes just as often. If downloads start failing, update it:

```bash
npm run update:yt-dlp
```

Run the tests with `npm test`.

## ⚠️ Disclaimer

Only download content you have the right to. Respect creators and each platform's terms of service.

## ⭐ Support

If you like this project, ⭐ the repo and share it. Feedback and contributions are welcome.
