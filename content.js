(function () {
  'use strict';

  const HASH_MARK = 'xtc';
  if (!window.location.hash.includes(HASH_MARK)) return;

  try {
    history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch (_) {}

  /** 选中项：url -> { url, filename }，用于下载时保留正确扩展名 */
  const selectedItems = new Map();
  const imageToUrl = new WeakMap();

  /** 仅处理信息流中的媒体图（pbs.twimg.com/media），排除头像等；返回原图 URL（name=orig） */
  function getImageUrl(img) {
    let url = (img.src || img.getAttribute('src') || '').trim();
    if (!url || !url.includes('pbs.twimg.com/media')) return '';
    if (url.includes('profile_images')) return '';
    if (url.includes('name=') || url.includes('?format=')) {
      url = url.replace(/\bname=[^&]+/g, 'name=orig').replace(/\?format=[^&]+/, '?format=jpg');
    } else if (url.indexOf('?') !== -1) {
      url = url + '&name=orig';
    } else {
      url = url + '?name=orig';
    }
    return url;
  }

  /** 是否为需注入复选框的媒体图（仅 pbs.twimg.com/media，排除头像） */
  function isMediaImage(img) {
    const url = (img.src || img.getAttribute('src') || '').trim();
    return url.includes('pbs.twimg.com/media') && !url.includes('profile_images');
  }

  function ensureOverlay(img) {
    if (img.dataset.xtcDone === '1') return;
    if (!isMediaImage(img)) return;
    const url = getImageUrl(img);
    if (!url) return;
    img.dataset.xtcDone = '1';
    imageToUrl.set(img, url);

    const parent = img.parentElement;
    if (!parent) return;

    const circle = document.createElement('div');
    circle.className = 'xtc-circle';
    circle.setAttribute('aria-label', '选择图片');
    circle.addEventListener('click', (e) => {
      try {
        e.preventDefault();
        e.stopPropagation(); /* 防止触发 X 默认图片放大浮层与父级默认行为 */
        const tweet = getTweet(img);
        let urlsInGroup = tweet ? getAllOrigUrlsInTweet(tweet) : [imageToUrl.get(img) || url];
        const isAlbumResult = isAlbum(img);
        const tweetId = getTweetIdFromImg(img);
        if (urlsInGroup.length <= 1 && isAlbumResult && tweetId) {
          setBarLoading(true);
          chrome.runtime.sendMessage({ type: 'FETCH_TWEET_MEDIA', tweetId }, (res) => {
            setBarLoading(false);
            try {
              if (chrome.runtime?.lastError) return;
              if (res && res.ok && res.items && res.items.length) {
                applyGroupSelection(tweet, res.items, circle);
                return;
              }
              const fallback = urlsInGroup.map(toOrigUrl).map((u, i) => ({ url: u, filename: getDefaultFilename(u, selectedItems.size + i) }));
              applyGroupSelection(tweet, fallback, circle);
            } catch (_) {}
          });
          return;
        }
        const finalUrlsArray = urlsInGroup.map(toOrigUrl);
        const items = finalUrlsArray.map((u, i) => ({ url: u, filename: getDefaultFilename(u, selectedItems.size + i) }));
        applyGroupSelection(tweet, items, circle);
      } catch (err) {
        console.warn('X Timeline Calendar checkbox click error:', err);
      }
    });

    const wrap = document.createElement('div');
    wrap.className = 'xtc-media-wrap';
    wrap.appendChild(circle);

    const wrapper = document.createElement('div');
    wrapper.className = 'xtc-img-wrapper';
    parent.insertBefore(wrapper, img);
    wrapper.appendChild(img);
    wrapper.appendChild(wrap);
  }

  function countMediaInEl(el) {
    if (!el) return 0;
    return Array.from(el.querySelectorAll('img[src*="pbs.twimg.com/media"]')).filter(
      (i) => !(i.src || '').includes('profile_images')
    ).length;
  }

  /**
   * 仅返回「当前这一个媒体单元格」的容器，绝不返回包含同行多格的 Row。
   * 用于限制勾选与 querySelector 的作用域，避免误选整行。
   */
  function getMediaCell(img) {
    try {
      const bySelector = img.closest('div[style*="width: 33"], a[role="link"], li');
      if (bySelector) return bySelector;
      const tweet = img.closest('article') || img.closest('[data-testid="tweet"]');
      let el = img.parentElement;
      while (el && el !== tweet) {
        if (countMediaInEl(el) === 1) return el;
        el = el.parentElement;
      }
    } catch (_) {}
    return img.parentElement || null;
  }

  /** 在节点内获取媒体图列表（仅 pbs.twimg.com/media，排除头像） */
  function getMediaImagesWithin(el) {
    if (!el) return [];
    return Array.from(el.querySelectorAll('img[src*="pbs.twimg.com/media"]')).filter(
      (i) => !(i.src || '').includes('profile_images')
    );
  }

  /**
   * 从推文节点内收集该条推文关联的**所有**高清原图 URL（多图组时不止封面）。
   * 先取所有 media img 的 src，再兜底从 a[href*="pbs.twimg.com/media"] 取 href，合并去重并统一转为 name=orig。
   */
  function getAllOrigUrlsInTweet(tweet) {
    if (!tweet) return [];
    const urlSet = new Set();
    getMediaImagesWithin(tweet).forEach((img) => {
      const u = getImageUrl(img);
      if (u) urlSet.add(u);
    });
    tweet.querySelectorAll('a[href*="pbs.twimg.com/media"]').forEach((a) => {
      let raw = (a.getAttribute('href') || a.href || '').trim();
      if (!raw || raw.includes('profile_images')) return;
      if (raw.startsWith('/')) raw = 'https://x.com' + raw;
      let u = raw;
      if (u.includes('name=') || u.includes('?format='))
        u = u.replace(/\bname=[^&]+/g, 'name=orig').replace(/\?format=[^&]+/, '?format=jpg');
      else u = u.indexOf('?') !== -1 ? u + '&name=orig' : u + '?name=orig';
      if (u.includes('pbs.twimg.com/media')) urlSet.add(u);
    });
    return Array.from(urlSet);
  }

  /** 当前图片所属的推文根节点（用于多图组整条推文作用域） */
  function getTweet(img) {
    return img.closest('article') || img.closest('[data-testid="tweet"]') || null;
  }

  /** 将一组媒体项（{ url, filename }）的勾选状态应用到 UI，并刷新悬浮窗计数 */
  function applyGroupSelection(tweet, items, circle) {
    const list = Array.isArray(items) ? items : [];
    const urls = list.map((it) => (typeof it === 'string' ? it : it && it.url)).filter(Boolean);
    const anySelected = urls.some((u) => selectedItems.has(u));
    if (anySelected) {
      urls.forEach((u) => selectedItems.delete(u));
      (tweet ? tweet.querySelectorAll('.xtc-circle') : circle ? [circle] : []).forEach((c) =>
        c && c.classList.remove('xtc-selected')
      );
    } else {
      list.forEach((it) => {
        const url = typeof it === 'string' ? it : it && it.url;
        const filename = typeof it === 'object' && it && it.filename ? it.filename : getDefaultFilename(url, selectedItems.size);
        if (url) selectedItems.set(url, { url, filename });
      });
      (tweet ? tweet.querySelectorAll('.xtc-circle') : circle ? [circle] : []).forEach((c) =>
        c && c.classList.add('xtc-selected')
      );
    }
    updateBar();
  }

  function getDefaultFilename(url, index) {
    const ext = getExtFromUrl(url);
    return `xtc_${Date.now()}_${index}.${ext}`;
  }

  function getExtFromUrl(url) {
    if (!url || typeof url !== 'string') return 'jpg';
    if (url.includes('.mp4') || url.includes('video') || url.includes('variant')) return 'mp4';
    const m = url.match(/\.(jpe?g|png|gif|webp)(?:\?|$)/i);
    return m ? m[1].replace('jpeg', 'jpg').toLowerCase() : 'jpg';
  }

  /** 将任意媒体 URL 统一为 name=orig */
  function toOrigUrl(u) {
    if (!u || !u.includes('pbs.twimg.com/media')) return u;
    u = u.replace(/\bname=[^&]+/g, 'name=orig').replace(/\?format=[^&]+/, '?format=jpg');
    if (u.indexOf('?') !== -1 && !u.includes('name=')) u += '&name=orig';
    else if (u.indexOf('?') === -1) u += '?name=orig';
    return u;
  }

  /**
   * 是否判定为多图组：包裹图的 <a> 含 /photo/，或推文内存在 /photo/ 链接，或单元格/推文内存在多图 SVG 图标。
   */
  function isAlbum(img) {
    const cell = getMediaCell(img);
    const link = img.closest('a[href*="/photo/"]');
    if (link) return true;
    const tweet = getTweet(img);
    if (!tweet) return false;
    if (tweet.querySelector('a[href*="/photo/"]')) return true;
    const scope = cell || tweet;
    const svgs = scope.querySelectorAll('svg');
    for (const svg of svgs) {
      const paths = svg.querySelectorAll('path');
      if (paths.length >= 2) return true;
      const d = (svg.getAttribute('d') || (paths[0] && paths[0].getAttribute('d')) || '').trim();
      if (d && (d.includes('M') && d.includes('L') && d.length > 50)) return true;
    }
    return false;
  }

  /** 从包裹当前图片的 <a role="link"> 的 href 中截取纯 Tweet ID（如 /Janhae/status/2029914489622254066/photo/1 → 2029914489622254066） */
  function getTweetIdFromImg(img) {
    const a = img.closest('a[role="link"]') || img.closest('a[href*="/status/"]');
    if (!a) return '';
    const href = (a.getAttribute('href') || a.href || '').trim();
    const m = href.match(/\/status\/(\d+)/);
    return m ? m[1] : '';
  }

  /** 从媒体链接（视频/GIF）的 href 截取 Tweet ID */
  function getTweetIdFromLink(link) {
    if (!link || !link.getAttribute) return '';
    const href = (link.getAttribute('href') || link.href || '').trim();
    const m = href.match(/\/status\/(\d+)/);
    return m ? m[1] : '';
  }

  /** 为视频/GIF 单元格注入选择圆圈（链接带 /video/ 或 /gif/，不依赖 DOM 内图片） */
  function ensureOverlayForMediaLink(link) {
    if (!link || link.dataset.xtcMediaDone === '1') return;
    const href = (link.getAttribute('href') || link.href || '').trim();
    if (!href.includes('/status/') || (!href.includes('/video/') && !href.includes('/gif/'))) return;
    link.dataset.xtcMediaDone = '1';
    const tweet = getTweet(link);
    const circle = document.createElement('div');
    circle.className = 'xtc-circle';
    circle.setAttribute('aria-label', '选择媒体');
    circle.addEventListener('click', (e) => {
      try {
        e.preventDefault();
        e.stopPropagation();
        const tweetId = getTweetIdFromLink(link);
        if (!tweetId) return;
        setBarLoading(true);
        chrome.runtime.sendMessage({ type: 'FETCH_TWEET_MEDIA', tweetId }, (res) => {
          setBarLoading(false);
          try {
            if (chrome.runtime?.lastError) return;
            if (res && res.ok && res.items && res.items.length) {
              applyGroupSelection(tweet, res.items, circle);
            }
          } catch (_) {}
        });
      } catch (err) {
        console.warn('X Timeline Calendar media link click error:', err);
      }
    });
    const wrap = document.createElement('div');
    wrap.className = 'xtc-media-wrap';
    wrap.appendChild(circle);
    link.style.position = link.style.position || 'relative';
    link.appendChild(wrap);
  }

  /** 推文详情页根 URL（用于本组全选等；从推文内任意 /status/ 链接截取） */
  function getTweetStatusUrl(tweet) {
    if (!tweet) return '';
    const a = tweet.querySelector('a[href*="/status/"]');
    if (!a) return '';
    let href = (a.getAttribute('href') || a.href || '').trim();
    if (href.startsWith('/')) href = 'https://x.com' + href;
    return href.replace(/\/photo\/\d+.*$/, '').split('?')[0];
  }

  function addGroupButtons() {
    try {
      const imgs = document.querySelectorAll('img[src*="pbs.twimg.com/media"]');
      const tweets = new Set();
      imgs.forEach((img) => {
        try {
          if (!isMediaImage(img)) return;
          const tweet = getTweet(img);
          if (!tweet || tweet.querySelector('.xtc-group-download-btn')) return;
          const urls = getAllOrigUrlsInTweet(tweet);
          if (urls.length >= 2 || (urls.length >= 1 && isAlbum(img))) tweets.add(tweet);
        } catch (_) {}
      });
      tweets.forEach((tweet) => {
        try {
          let urls = getAllOrigUrlsInTweet(tweet);
          const albumOnly = urls.length < 2 && isAlbum(tweet.querySelector('img[src*="pbs.twimg.com/media"]'));
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'xtc-group-download-btn';
          btn.textContent = '本组全选';
          btn.setAttribute('aria-label', '本组全部加入下载列表');
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const firstImg = tweet.querySelector('img[src*="pbs.twimg.com/media"]');
            const tweetId = firstImg ? getTweetIdFromImg(firstImg) : '';
            if (albumOnly && tweetId) {
              setBarLoading(true);
              chrome.runtime.sendMessage({ type: 'FETCH_TWEET_MEDIA', tweetId }, (res) => {
                setBarLoading(false);
                try {
                  if (chrome.runtime?.lastError) return;
                  if (res && res.ok && res.items && res.items.length) {
                    applyGroupSelection(tweet, res.items, null);
                    return;
                  }
                  const fallback = urls.map(toOrigUrl).map((u, i) => ({ url: u, filename: getDefaultFilename(u, selectedItems.size + i) }));
                  applyGroupSelection(tweet, fallback, null);
                } catch (_) {}
              });
            } else {
              const items = urls.map(toOrigUrl).map((u, i) => ({ url: u, filename: getDefaultFilename(u, selectedItems.size + i) }));
              applyGroupSelection(tweet, items, null);
            }
          });
          const cell = getMediaCell(tweet.querySelector('img[src*="pbs.twimg.com/media"]'));
          const container = cell || tweet;
          container.style.position = container.style.position || 'relative';
          container.appendChild(btn);
        } catch (_) {}
      });
    } catch (_) {}
  }

  function scan() {
    try {
      document.querySelectorAll('img[src*="pbs.twimg.com/media"]').forEach((img) => {
        try { ensureOverlay(img); } catch (_) {}
      });
      document.querySelectorAll('a[href*="/status/"][href*="/video/"], a[href*="/status/"][href*="/gif/"]').forEach((link) => {
        try { ensureOverlayForMediaLink(link); } catch (_) {}
      });
      addGroupButtons();
    } catch (_) {}
  }

  let barEl = null;
  function updateBar() {
    const n = selectedItems.size;
    if (!barEl) return;
    const label = barEl.querySelector('.xtc-bar-label');
    const btn = barEl.querySelector('.xtc-bar-btn');
    if (label) label.textContent = n ? `已选择 ${n} 个项目` : '';
    if (btn) btn.disabled = n === 0;
    barEl.style.display = n > 0 ? '' : 'none';
  }

  function setBarLoading(loading) {
    if (!barEl) return;
    const label = barEl.querySelector('.xtc-bar-label');
    const btn = barEl.querySelector('.xtc-bar-btn');
    if (loading) {
      barEl.style.display = '';
      if (label) label.textContent = '加载中...';
      if (btn) btn.disabled = true;
    } else {
      updateBar();
    }
  }

  function createBar() {
    if (document.getElementById('xtc-download-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'xtc-download-bar';
    bar.className = 'xtc-download-bar';
    bar.innerHTML = '<span class="xtc-bar-label"></span><button type="button" class="xtc-bar-btn" disabled>一键下载</button>';
    const btn = bar.querySelector('.xtc-bar-btn');
    const label = bar.querySelector('.xtc-bar-label');
    bar.style.display = 'none';
    btn.addEventListener('click', () => {
      const items = Array.from(selectedItems.values());
      if (items.length === 0) return;
      try {
        chrome.runtime.sendMessage({ type: 'downloadAsZip', items }, (res) => {
          try {
            if (chrome.runtime?.lastError) return;
            if (res && res.ok) {
              label.textContent = `已下载 ${res.count} 个项目`;
              selectedItems.clear();
              document.querySelectorAll('.xtc-circle.xtc-selected').forEach((el) => el.classList.remove('xtc-selected'));
              updateBar();
            }
          } catch (_) {}
        });
      } catch (_) {}
    });
    document.body.appendChild(bar);
    barEl = bar;
    updateBar();
  }

  const observer = new MutationObserver(() => scan());
  observer.observe(document.body, { childList: true, subtree: true });
  scan();
  createBar();
})();
