'use strict';

try {
  importScripts('lib/jszip.min.js');
} catch (e) {
  console.error('X Timeline Calendar: 未找到 lib/jszip.min.js，请按 lib/README.md 下载后重载扩展。', e);
}

function toOrigUrl(u) {
  if (!u || !u.includes('pbs.twimg.com/media')) return u;
  u = u.replace(/\bname=[^&]+/g, 'name=orig').replace(/\?format=[^&]+/, '?format=jpg');
  if (u.indexOf('?') !== -1 && !u.includes('name=')) u += '&name=orig';
  else if (u.indexOf('?') === -1) u += '?name=orig';
  return u;
}

/** 从 mediaDetails 中取最高比特率的 mp4 URL（用于 video / animated_gif） */
function pickBestMp4Variant(media) {
  const vi = media.video_info || media.videoInfo;
  const variants = vi && (vi.variants || vi.variant);
  if (!Array.isArray(variants) || variants.length === 0) return null;
  const mp4s = variants.filter((v) => (v.content_type || v.contentType || '').toLowerCase().includes('mp4') && (v.url || v.src));
  if (mp4s.length === 0) return variants[0].url || variants[0].src || null;
  mp4s.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
  return mp4s[0].url || mp4s[0].src || null;
}

/** 根据 Tweet ID 拉取该推文全部媒体（图片 orig + 视频/GIF 最高清 mp4），返回 [{ url, filename }] */
async function fetchTweetMediaById(tweetId) {
  const items = [];
  const seenUrls = new Set();
  function addPhoto(url, index) {
    url = toOrigUrl(url);
    if (!url || !url.includes('pbs.twimg.com/media') || seenUrls.has(url)) return;
    seenUrls.add(url);
    const ext = getExtFromUrl(url);
    items.push({ url, filename: `photo_${items.length + 1}.${ext}` });
  }
  function addVideo(url, index, isGif) {
    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);
    items.push({ url, filename: (isGif ? `gif_` : `video_`) + (items.length + 1) + '.mp4' });
  }
  try {
    const syndicationUrl = 'https://cdn.syndication.twimg.com/tweet-result?id=' + tweetId + '&token=1';
    const res = await fetch(syndicationUrl);
    const data = await res.json();
    if (data && typeof data === 'object') {
      if (Array.isArray(data.mediaDetails)) {
        data.mediaDetails.forEach((m, i) => {
          const type = (m.type || '').toLowerCase();
          if (type === 'photo') {
            const u = m.media_url_https || m.media_url;
            if (u && typeof u === 'string') addPhoto(u, i);
            return;
          }
          if (type === 'video' || type === 'animated_gif') {
            const u = pickBestMp4Variant(m);
            if (u) addVideo(u, i, type === 'animated_gif');
          }
        });
      }
      if (Array.isArray(data.photos)) {
        data.photos.forEach((p) => {
          const u = p.url;
          if (u && typeof u === 'string' && u.includes('pbs.twimg.com/media')) addPhoto(u);
        });
      }
      if (Array.isArray(data.video)) {
        data.video.forEach((v) => {
          const u = v.url || v.src || pickBestMp4Variant(v);
          if (u) addVideo(u, 0, false);
        });
      }
    }
  } catch (_) {}
  if (items.length === 0) {
    try {
      const fallbackUrl = 'https://x.com/i/web/status/' + tweetId;
      const res = await fetch(fallbackUrl);
      const html = await res.text();
      const re = /https:\/\/pbs\.twimg\.com\/media\/[A-Za-z0-9_-]+(?:\?[^"'\s]*)?/g;
      let m;
      let idx = 0;
      while ((m = re.exec(html)) !== null) {
        if (m[0].includes('profile_images')) continue;
        const url = toOrigUrl(m[0]);
        if (seenUrls.has(url)) continue;
        seenUrls.add(url);
        const ext = getExtFromUrl(url);
        items.push({ url, filename: `photo_${++idx}.${ext}` });
      }
    } catch (_) {}
  }
  return items;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === 'FETCH_TWEET_MEDIA') {
    const tweetId = (msg.tweetId || '').toString().trim();
    if (!tweetId || !/^\d+$/.test(tweetId)) {
      sendResponse({ ok: false, items: [] });
      return true;
    }
    fetchTweetMediaById(tweetId).then((items) => sendResponse({ ok: true, items })).catch(() => sendResponse({ ok: false, items: [] }));
    return true;
  }
  if (msg.type === 'getAlbumUrls') {
    const statusUrl = msg.statusUrl || '';
    if (!statusUrl || !statusUrl.includes('/status/')) {
      sendResponse({ ok: false, urls: [] });
      return true;
    }
    const tweetIdMatch = statusUrl.match(/\/status\/(\d+)/);
    const tweetId = tweetIdMatch ? tweetIdMatch[1] : '';
    if (tweetId) {
      fetchTweetMediaById(tweetId).then((urls) => sendResponse({ ok: true, urls })).catch(() => sendResponse({ ok: false, urls: [] }));
      return true;
    }
    (async () => {
      try {
        const fullUrl = statusUrl.startsWith('http') ? statusUrl : 'https://x.com' + (statusUrl.startsWith('/') ? statusUrl : '/' + statusUrl);
        const res = await fetch(fullUrl, { credentials: 'include' });
        const html = await res.text();
        const urlSet = new Set();
        const re = /https?:\/\/pbs\.twimg\.com\/media\/[A-Za-z0-9_-]+[^"'\s]*/g;
        let m;
        while ((m = re.exec(html)) !== null) {
          let u = m[0];
          if (u.includes('profile_images')) continue;
          urlSet.add(toOrigUrl(u));
        }
        sendResponse({ ok: true, urls: Array.from(urlSet) });
      } catch (e) {
        sendResponse({ ok: false, urls: [] });
      }
    })();
    return true;
  }
  if (msg.type === 'downloadAsZip') {
    const rawItems = Array.isArray(msg.items) ? msg.items : [];
    const items = rawItems.length > 0
      ? rawItems.map((it) => (typeof it === 'string' ? { url: it, filename: `xtc_${Date.now()}_${rawItems.indexOf(it)}.${getExtFromUrl(it)}` } : { url: it.url, filename: it.filename || `xtc_${Date.now()}_${rawItems.indexOf(it)}.${getExtFromUrl(it.url)}` }))
      : (Array.isArray(msg.urls) ? msg.urls : []).map((url, i) => ({ url, filename: `xtc_${Date.now()}_${i}.${getExtFromUrl(url)}` }));
    if (items.length === 0) {
      sendResponse({ ok: false, error: 'no urls' });
      return true;
    }
    const useZip = items.length > 10;
    if (!useZip) {
      let done = 0;
      items.forEach((it) => {
        const filename = it.filename || `xtc_${Date.now()}_${done}.${getExtFromUrl(it.url)}`;
        chrome.downloads.download({ url: it.url, filename, saveAs: false }, () => {
          done += 1;
          if (done === items.length) sendResponse({ ok: true, count: items.length });
        });
      });
      return true;
    }
    (async () => {
      try {
        if (typeof JSZip === 'undefined') {
          sendResponse({ ok: false, error: 'JSZip not loaded' });
          return;
        }
        const zip = new JSZip();
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          try {
            const res = await fetch(it.url, { mode: 'cors' });
            if (!res.ok) continue;
            const blob = await res.blob();
            const name = it.filename || `file_${i + 1}.${getExtFromUrl(it.url)}`;
            zip.file(name, blob, { binary: true });
          } catch (_) {}
        }
        const blob = await zip.generateAsync({ type: 'blob' });
        const dataUrl = await blobToDataUrl(blob);
        const zipFilename = `X_Media_Bundle_${Date.now()}.zip`;
        await new Promise((resolve, reject) => {
          chrome.downloads.download({ url: dataUrl, filename: zipFilename, saveAs: false }, (id) => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else resolve(id);
          });
        });
        sendResponse({ ok: true, count: items.length });
      } catch (e) {
        sendResponse({ ok: false, error: String(e && e.message || e) });
      }
    })();
    return true;
  }
  if (msg.type === 'downloadImages') {
    const urls = msg.urls || [];
    if (urls.length === 0) {
      sendResponse({ ok: false, error: 'no urls' });
      return true;
    }
    let done = 0;
    const total = urls.length;
    urls.forEach((item, index) => {
      const url = typeof item === 'string' ? item : item.url;
      const name = typeof item === 'string' ? undefined : item.filename;
      const filename = name || `xtc_${Date.now()}_${index}.jpg`;
      chrome.downloads.download({ url, filename, saveAs: false }, () => {
        done += 1;
        if (done === total) sendResponse({ ok: true, count: total });
      });
    });
    return true;
  }
});

function getExtFromUrl(url) {
  const u = url || '';
  if (u.includes('.mp4') || u.includes('video') || u.includes('variant')) return 'mp4';
  const m = u.match(/\.(jpe?g|png|gif|webp)(?:\?|$)/i);
  return (m && m[1]) ? m[1].replace('jpeg', 'jpg').toLowerCase() : 'jpg';
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('FileReader failed'));
    r.readAsDataURL(blob);
  });
}
