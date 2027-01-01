'use strict';

const PLATFORMS = {
  instagram: ['instagram.com', 'instagr.am'],
  facebook: ['facebook.com', 'fb.watch', 'fb.com'],
  youtube: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'],
};

const PLATFORM_NAMES = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube',
};

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;

function baseHost(hostname) {
  return hostname.toLowerCase().replace(/\.$/, '').replace(/^(www|m|mobile|web|music)\./, '');
}

function detectPlatform(urlStr) {
  let url;
  try {
    url = new URL(urlStr);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password) return null;

  const host = baseHost(url.hostname);
  for (const [platform, hosts] of Object.entries(PLATFORMS)) {
    if (hosts.includes(host)) return platform;
  }
  return null;
}

function extractUrls(text = '', entities = []) {
  const found = [];
  for (const e of entities || []) {
    if (e.type === 'url') found.push(text.substr(e.offset, e.length));
    else if (e.type === 'text_link' && e.url) found.push(e.url);
  }
  if (found.length === 0) {
    found.push(...(text.match(URL_RE) || []));
  }
  return found
    .map((u) => u.replace(/[)\].,!?]+$/, ''))
    .map((u) => (/^https?:\/\//i.test(u) ? u : `https://${u}`));
}

function findSupportedUrl(text, entities) {
  for (const url of extractUrls(text, entities)) {
    const platform = detectPlatform(url);
    if (platform) return { url, platform };
  }
  return null;
}

function cacheKey(urlStr) {
  const url = new URL(urlStr);
  const host = baseHost(url.hostname);
  const platform = detectPlatform(urlStr);

  if (platform === 'youtube') {
    let id = null;
    if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
    else if (url.searchParams.get('v')) id = url.searchParams.get('v');
    else {
      const m = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{6,})/);
      if (m) id = m[1];
    }
    if (id) return `youtube:${id}`;
  }

  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  if (platform === 'facebook') {
    const keep = ['v', 'story_fbid', 'id', 'fbid'];
    const params = keep
      .filter((k) => url.searchParams.has(k))
      .map((k) => `${k}=${url.searchParams.get(k)}`)
      .join('&');
    return `facebook:${host}${pathname}${params ? `?${params}` : ''}`;
  }

  return `${platform}:${host}${pathname}`;
}

module.exports = { detectPlatform, extractUrls, findSupportedUrl, cacheKey, PLATFORM_NAMES };
