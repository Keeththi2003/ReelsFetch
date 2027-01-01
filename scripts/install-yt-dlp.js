#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const RELEASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/';

function assetName() {
  const { platform, arch } = process;
  if (platform === 'linux' && arch === 'x64') return 'yt-dlp_linux';
  if (platform === 'linux' && arch === 'arm64') return 'yt-dlp_linux_aarch64';
  if (platform === 'darwin') return 'yt-dlp_macos';
  if (platform === 'win32') return 'yt-dlp.exe';
  return null;
}

async function main() {
  if (process.env.YTDLP_PATH || process.env.SKIP_YTDLP_DOWNLOAD) {
    console.log('yt-dlp: skipping download (YTDLP_PATH or SKIP_YTDLP_DOWNLOAD is set)');
    return;
  }

  const force = process.argv.includes('--force');
  const binDir = path.join(__dirname, '..', 'bin');
  const target = path.join(binDir, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');

  if (fs.existsSync(target) && !force) {
    console.log(`yt-dlp: already installed at ${target} (use --force to update)`);
    return;
  }

  const asset = assetName();
  if (!asset) {
    console.warn(`yt-dlp: no standalone build for ${process.platform}/${process.arch}. Install yt-dlp yourself and set YTDLP_PATH.`);
    return;
  }

  console.log(`yt-dlp: downloading ${asset}…`);
  const res = await fetch(RELEASE + asset, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${RELEASE + asset}`);
  const bytes = Buffer.from(await res.arrayBuffer());

  fs.mkdirSync(binDir, { recursive: true });
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, bytes, { mode: 0o755 });
  fs.renameSync(tmp, target);
  console.log(`yt-dlp: installed ${(bytes.length / 1024 / 1024).toFixed(1)} MB to ${target}`);
}

main().catch((err) => {
  console.warn(`yt-dlp: download failed (${err.message}). Install it manually or set YTDLP_PATH.`);
});
